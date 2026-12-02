//! Port de `src/app/api/vix/route.ts`: arma la respuesta a partir del JSON de gráficos de Yahoo.
use serde_json::{json, Value};

/// Un día de la serie: tiempo (ms), cierre, máximo, mínimo (como `toPoints` + `p.h ?? p.c`).
pub struct Dia {
    t: f64,
    c: f64,
    h: f64,
    l: f64,
}

/// Una barra de Yahoo como `toPoints`: sin tiempo o sin cierre numérico no cuenta; máximo y mínimo
/// valen solo si llegan apertura, máximo y mínimo (si no, caen al cierre). Lo usan los dos lectores.
pub fn vela(
    t: Option<f64>,
    c: Option<f64>,
    o: Option<f64>,
    h: Option<f64>,
    l: Option<f64>,
) -> Option<Dia> {
    let (t, c) = (t?, c?);
    let (h, l) = match (o, h, l) {
        (Some(_), Some(h), Some(l)) => (h, l),
        _ => (c, c),
    };
    Some(Dia {
        t: t * 1000.0,
        c,
        h,
        l,
    })
}

/// Número como `Value`, como lo escribe `JSON.stringify` (para respuestas chicas como /api/health).
pub fn num(v: f64) -> Value {
    if v.fract() == 0.0 && v.abs() < 9.007_199_254_740_992e15 {
        json!(v as i64)
    } else {
        json!(v)
    }
}

/// Escribe un número como `JSON.stringify`: entero sin ".0"; si no, la forma decimal más corta (ryu).
/// ponytail: los exponentes (<1e-6 o >=1e21) salen distinto que en JS; aquí no aparecen (VIX y fechas en ms).
fn js_en(s: &mut String, v: f64) {
    if v.fract() == 0.0 && v.abs() < 9.007_199_254_740_992e15 {
        s.push_str(itoa::Buffer::new().format(v as i64));
    } else {
        s.push_str(ryu::Buffer::new().format_finite(v));
    }
}

#[cfg(test)]
fn js(v: f64) -> String {
    let mut s = String::new();
    js_en(&mut s, v);
    s
}

/// `Math.round(v * 100) / 100` de JavaScript (redondea .5 hacia +infinito).
fn r2(v: f64) -> f64 {
    (v * 100.0 + 0.5).floor() / 100.0
}

// Solo los campos que se usan: leer el JSON de Yahoo (530 KB en 20 años) con tipos fijos es
// mucho más barato en WebAssembly que armar un árbol `Value` completo.
#[derive(serde::Deserialize)]
struct Grafico {
    chart: Cuerpo,
}
#[derive(serde::Deserialize)]
struct Cuerpo {
    result: Option<Vec<Resultado>>,
    error: Option<ErrorY>,
}
#[derive(serde::Deserialize)]
struct ErrorY {
    description: Option<String>,
}
#[derive(serde::Deserialize, Default)]
struct Resultado {
    #[serde(default)]
    timestamp: Vec<Option<f64>>,
    #[serde(default)]
    indicators: Indicadores,
}
#[derive(serde::Deserialize, Default)]
struct Indicadores {
    #[serde(default)]
    quote: Vec<Columnas>,
}
#[derive(serde::Deserialize, Default)]
struct Columnas {
    #[serde(default)]
    close: Vec<Option<f64>>,
    #[serde(default)]
    open: Vec<Option<f64>>,
    #[serde(default)]
    high: Vec<Option<f64>>,
    #[serde(default)]
    low: Vec<Option<f64>>,
}

/// `toPoints` de yahoo.ts: solo barras con cierre numérico; máximo y mínimo valen si llegan apertura, máximo y mínimo.
fn dias(texto: &str) -> Result<Vec<Dia>, String> {
    let g: Grafico = serde_json::from_str(texto).map_err(|_| {
        format!(
            "[yahoo] 502: respuesta no-JSON: {}",
            texto.chars().take(80).collect::<String>()
        )
    })?;
    let Some(r) = g.chart.result.and_then(|v| v.into_iter().next()) else {
        let d = g
            .chart
            .error
            .and_then(|e| e.description)
            .filter(|s| !s.is_empty())
            .unwrap_or_else(|| "sin datos".into());
        return Err(format!("[yahoo] 404: {d}"));
    };
    let q = r.indicators.quote.into_iter().next().unwrap_or_default();
    let col = |v: &Vec<Option<f64>>, i: usize| v.get(i).copied().flatten();
    let mut out = Vec::with_capacity(r.timestamp.len());
    for (i, t) in r.timestamp.iter().enumerate() {
        out.extend(vela(
            *t,
            col(&q.close, i),
            col(&q.open, i),
            col(&q.high, i),
            col(&q.low, i),
        ));
    }
    Ok(out)
}

/// `?solo=1`: el último cierre positivo, sin redondear. Devuelve el JSON ya escrito.
pub fn solo(texto: &str) -> Result<String, String> {
    Ok(solo_de(dias(texto)?))
}

/// Lo mismo que `solo`, con los días ya leídos.
pub fn solo_de(dias: Vec<Dia>) -> String {
    let mut s = String::from("{\"actual\":");
    match dias.into_iter().rfind(|d| d.c > 0.0) {
        Some(d) => {
            js_en(&mut s, d.c);
            s.push_str(",\"t\":");
            js_en(&mut s, d.t);
        }
        None => s.push_str("null,\"t\":null"),
    }
    s.push('}');
    s
}

/// Serie completa: `[t, cierre, máximo, mínimo]` por día y los 8 picos más altos separados más de 182 días.
pub fn completo(texto: &str) -> Result<String, String> {
    Ok(completo_de(dias(texto)?))
}

/// Lo mismo que `completo`, con los días ya leídos.
pub fn completo_de(dias: Vec<Dia>) -> String {
    let d: Vec<[f64; 4]> = dias
        .into_iter()
        .filter(|d| d.c > 0.0)
        .map(|d| [d.t, r2(d.c), r2(d.h), r2(d.l)])
        .collect();
    let mut orden: Vec<&[f64; 4]> = d.iter().collect();
    orden.sort_by(|a, b| b[2].partial_cmp(&a[2]).unwrap_or(std::cmp::Ordering::Equal)); // estable, como Array.sort
    let mut picos: Vec<(f64, f64)> = Vec::new();
    for x in orden {
        if picos.len() >= 8 {
            break;
        }
        if picos.iter().all(|(t, _)| (t - x[0]).abs() > 182.0 * 864e5) {
            picos.push((x[0], x[2]));
        }
    }
    let mut s = String::with_capacity(d.len() * 40 + 400);
    s.push_str("{\"actual\":");
    match d.last() {
        Some(x) => js_en(&mut s, x[1]),
        None => s.push_str("null"),
    }
    s.push_str(",\"dias\":[");
    for (i, x) in d.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push('[');
        for (j, &v) in x.iter().enumerate() {
            if j > 0 {
                s.push(',');
            }
            js_en(&mut s, v);
        }
        s.push(']');
    }
    s.push_str("],\"picos\":[");
    for (i, (t, v)) in picos.iter().enumerate() {
        if i > 0 {
            s.push(',');
        }
        s.push_str("{\"t\":");
        js_en(&mut s, *t);
        s.push_str(",\"v\":");
        js_en(&mut s, *v);
        s.push('}');
    }
    s.push_str("]}");
    s
}

#[cfg(test)]
mod tests {
    use super::*;

    fn chart() -> String {
        json!({"chart": {"result": [{
            "timestamp": [100, 200, 300, 400],
            "indicators": {"quote": [{
                "close": [20.004, null, 30.125, 25.0],
                "open":  [19.0, 1.0, null, 24.0],
                "high":  [21.555, 1.0, 40.0, 26.0],
                "low":   [18.0, 1.0, 29.0, 24.5]
            }]}
        }], "error": null}})
        .to_string()
    }

    fn leer(s: &str) -> Value {
        serde_json::from_str(s).unwrap()
    }

    #[test]
    fn completo_igual_a_ts() {
        let v = leer(&completo(&chart()).unwrap());
        // El día 300 no trae apertura: máximo y mínimo caen al cierre (30.13); 20.004 → 20 (entero, sin ".0")
        assert_eq!(
            v["dias"],
            json!([
                [100000, 20, 21.56, 18],
                [300000, 30.13, 30.13, 30.13],
                [400000, 25, 26, 24.5]
            ])
        );
        assert_eq!(v["actual"], json!(25));
        // Todos dentro de 182 días: un solo pico, el más alto
        assert_eq!(v["picos"], json!([{"t": 300000, "v": 30.13}]));
    }

    #[test]
    fn solo_sin_redondear() {
        assert_eq!(
            leer(&solo(&chart()).unwrap()),
            json!({"actual": 25, "t": 400000})
        );
    }

    #[test]
    fn error_de_yahoo() {
        let e = completo(
            &json!({"chart": {"result": null, "error": {"description": "No data found"}}})
                .to_string(),
        )
        .unwrap_err();
        assert_eq!(e, "[yahoo] 404: No data found");
    }

    #[test]
    fn numeros_como_js() {
        for (v, t) in [
            (20.0, "20"),
            (21.56, "21.56"),
            (1796198400000.0, "1796198400000"),
            (19.399999618530273, "19.399999618530273"),
            (0.1 + 0.2, "0.30000000000000004"),
        ] {
            assert_eq!(js(v), t);
        }
    }

    #[test]
    fn redondeo_como_js() {
        assert_eq!(r2(1.005), 1.0); // 1.005*100 = 100.49999999999999 en JS también
        assert_eq!(r2(2.675), 2.68);
    }
}
