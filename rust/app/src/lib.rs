//! Puerta de entrada en Rust (ADR-004): atiende las rutas ya portadas y pasa todo lo demás
//! al worker de Next (`NEXT`, service binding), que sigue sirviendo las pantallas.
pub mod vix;

#[cfg(target_arch = "wasm32")]
mod puerta {
    use crate::vix;
    use serde_json::{json, Value};
    use std::time::Duration;
    use worker::*;

    const UA: &str = "Mozilla/5.0";

    #[event(fetch)]
    async fn fetch(req: Request, env: Env, ctx: Context) -> Result<Response> {
        let url = req.url()?;
        let ruta = url.path().to_string();
        let propia =
            req.method() == Method::Get && matches!(ruta.as_str(), "/api/health" | "/api/vix");
        if !propia {
            return env.service("NEXT")?.fetch_request(req).await;
        }
        // Caché del borde, igual que custom-worker.ts: s-maxage de la respuesta, o 60 s
        let cache = Cache::default();
        if let Some(hit) = cache.get(&req, false).await? {
            return Ok(hit);
        }
        let (status, cuerpo, smax) = match ruta.as_str() {
            "/api/health" => (200, health(&env).to_string(), None),
            _ => ruta_vix(&url).await,
        };
        let mut res = Response::ok(cuerpo)?.with_status(status);
        res.headers_mut().set("content-type", "application/json")?;
        if status != 200 {
            return Ok(res);
        }
        res.headers_mut().set(
            "cache-control",
            &format!("public, max-age=0, s-maxage={}", smax.unwrap_or(60)),
        )?;
        let copia = res.cloned()?;
        let clave = req.clone()?;
        ctx.wait_until(async move {
            let _ = Cache::default().put(&clave, copia).await;
        });
        Ok(res)
    }

    /// `/api/health`: qué llaves hay configuradas. `providers` lleva el estado de los proveedores
    /// de este isolate; en Rust arranca vacío (en Next depende de qué isolate responda).
    /// `secUserAgent` sale del secreto SEC_USER_AGENT (el valor por defecto de Next no se copia aquí).
    fn health(env: &Env) -> Value {
        let texto = |k: &str| {
            env.secret(k)
                .map(|s| s.to_string().trim().to_string())
                .ok()
                .filter(|s| !s.is_empty())
        };
        json!({
            "keys": {
                "finnhub": texto("FINNHUB_API_KEY").is_some(),
                "alphavantage": texto("ALPHAVANTAGE_API_KEY").is_some(),
                "marketaux": texto("MARKETAUX_API_KEY").is_some(),
                "polygon": texto("POLYGON_API_KEY").is_some(),
                "secUserAgent": texto("SEC_USER_AGENT"),
            },
            "providers": {},
            "now": vix::num(Date::now().as_millis() as f64),
        })
    }

    thread_local! {
        /// Caché en memoria del isolate, como `cached()` en cache.ts: clave → (vence en ms, cuerpo ya calculado).
        static MEMORIA: std::cell::RefCell<std::collections::HashMap<&'static str, (f64, String)>> = Default::default();
    }

    /// `/api/vix` y `/api/vix?solo=1`: (estado, cuerpo, s-maxage). Yahoo se guarda en memoria lo mismo
    /// que en yahooSerie: 20 años, 1 hora; 5 días, 5 minutos. Los errores no se guardan.
    async fn ruta_vix(url: &Url) -> (u16, String, Option<u32>) {
        let solo = url.query_pairs().any(|(k, v)| k == "solo" && !v.is_empty());
        let (clave, rango, ttl, smax) = if solo {
            ("vix:5d", "5d", 5.0 * 60_000.0, 300)
        } else {
            ("vix:20y", "20y", 3_600_000.0, 900)
        };
        let ahora = Date::now().as_millis() as f64;
        if let Some(c) = MEMORIA.with(|m| {
            m.borrow()
                .get(clave)
                .filter(|(vence, _)| *vence > ahora)
                .map(|(_, c)| c.clone())
        }) {
            return (200, c, Some(smax));
        }
        let r = match grafico("^VIX", rango, "1d").await {
            Ok(texto) => dias_js(&texto).map(|d| {
                if solo {
                    vix::solo_de(d)
                } else {
                    vix::completo_de(d)
                }
            }),
            Err(e) => Err(e),
        };
        match r {
            Ok(v) => {
                MEMORIA.with(|m| m.borrow_mut().insert(clave, (ahora + ttl, v.clone())));
                (200, v, Some(smax))
            }
            Err(e) => (502, json!({ "error": e }).to_string(), None),
        }
    }

    /// Lee el JSON de Yahoo con `JSON.parse` de JavaScript (nativo del motor): en WebAssembly leer 530 KB
    /// con serde cuesta 30–50 ms de CPU. Mismo resultado que `vix::dias` (lo prueban los casos).
    fn dias_js(texto: &str) -> std::result::Result<Vec<vix::Dia>, String> {
        use worker::js_sys::{Array, Reflect, JSON};
        use worker::wasm_bindgen::JsValue;
        let g = JSON::parse(texto).map_err(|_| {
            format!(
                "[yahoo] 502: respuesta no-JSON: {}",
                texto.chars().take(80).collect::<String>()
            )
        })?;
        let campo = |v: &JsValue, k: &str| {
            Reflect::get(v, &JsValue::from_str(k)).unwrap_or(JsValue::UNDEFINED)
        };
        let chart = campo(&g, "chart");
        let r = campo(&campo(&chart, "result"), "0");
        if !r.is_object() {
            let d = campo(&campo(&chart, "error"), "description")
                .as_string()
                .filter(|s| !s.is_empty())
                .unwrap_or_else(|| "sin datos".into());
            return Err(format!("[yahoo] 404: {d}"));
        }
        let q = campo(&campo(&campo(&r, "indicators"), "quote"), "0");
        // Cada columna a un Vec<Option<f64>>: null (o falta) queda None, igual que isNum
        let columna = |v: JsValue| -> Vec<Option<f64>> {
            if Array::is_array(&v) {
                Array::from(&v).iter().map(|x| x.as_f64()).collect()
            } else {
                Vec::new()
            }
        };
        let ts = columna(campo(&r, "timestamp"));
        let (c, o, h, l) = (
            columna(campo(&q, "close")),
            columna(campo(&q, "open")),
            columna(campo(&q, "high")),
            columna(campo(&q, "low")),
        );
        let en = |v: &Vec<Option<f64>>, i: usize| v.get(i).copied().flatten();
        Ok(ts
            .iter()
            .enumerate()
            .filter_map(|(i, t)| vix::vela(*t, en(&c, i), en(&o, i), en(&h, i), en(&l, i)))
            .collect())
    }

    /// `chart()` + `yfetch()` de yahoo.ts: hasta 4 intentos; ante 429/401/403 o fallo de red espera y,
    /// desde el tercero, pide la cookie de sesión de Yahoo.
    async fn grafico(
        simbolo: &str,
        rango: &str,
        intervalo: &str,
    ) -> std::result::Result<String, String> {
        let u = format!(
            "https://query1.finance.yahoo.com/v8/finance/chart/{}?interval={intervalo}&range={rango}&includePrePost=false&events=div%2Csplit",
            simbolo.replace('^', "%5E")
        );
        let mut ultimo = String::new();
        for intento in 0..4u64 {
            let cookie = if intento > 1 {
                sesion().await
            } else {
                String::new()
            };
            match pedir(&u, &cookie).await {
                Ok((st, texto)) if (200..300).contains(&st) => return Ok(texto),
                Ok((st, texto)) => {
                    ultimo = format!(
                        "[yahoo] {st}: {}",
                        texto.chars().take(200).collect::<String>()
                    );
                    if !matches!(st, 429 | 401 | 403) {
                        return Err(ultimo);
                    }
                }
                Err(e) => ultimo = format!("[yahoo] 0: {e}"),
            }
            Delay::from(Duration::from_millis(
                700 * (intento + 1) + (Date::now().as_millis() % 500),
            ))
            .await;
        }
        Err(ultimo)
    }

    async fn pedir(url: &str, cookie: &str) -> Result<(u16, String)> {
        let h = Headers::new();
        h.set("User-Agent", UA)?;
        h.set("Accept", "application/json")?;
        if !cookie.is_empty() {
            h.set("Cookie", cookie)?;
        }
        let mut init = RequestInit::new();
        init.with_headers(h);
        let mut r = Fetch::Request(Request::new_with_init(url, &init)?)
            .send()
            .await?;
        Ok((r.status_code(), r.text().await?))
    }

    /// Cookie A3/A1/B de fc.yahoo.com (la misma sesión que getSession en yahoo.ts, sin el crumb: el gráfico no lo usa).
    async fn sesion() -> String {
        let h = Headers::new();
        let _ = h.set("User-Agent", UA);
        let mut init = RequestInit::new();
        init.with_headers(h).with_redirect(RequestRedirect::Manual);
        let Ok(req) = Request::new_with_init("https://fc.yahoo.com", &init) else {
            return String::new();
        };
        let Ok(r) = Fetch::Request(req).send().await else {
            return String::new();
        };
        let crudo = r
            .headers()
            .get("set-cookie")
            .ok()
            .flatten()
            .unwrap_or_default();
        crudo
            .split(',')
            .filter_map(|c| c.trim().split(';').next())
            .filter(|c| {
                ["A3=", "A1=", "A1S=", "B="]
                    .iter()
                    .any(|p| c.starts_with(p))
            })
            .collect::<Vec<_>>()
            .join("; ")
    }
}
