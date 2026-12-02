//! Lo mismo que casos/ts.mts, en Rust: `cargo run --bin caso -- <chart.json> <solo|"">`.
use invirtiendoo_rs::vix;
use serde_json::json;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let chart = std::fs::read_to_string(&a[1]).expect("archivo");
    let solo = a.get(2).is_some_and(|m| !m.is_empty());
    let (r, cache) = if solo {
        (vix::solo(&chart), "s-maxage=300")
    } else {
        (vix::completo(&chart), "s-maxage=900")
    };
    let out = match r {
        Ok(body) => {
            json!({ "status": 200, "cache": cache, "body": serde_json::from_str::<serde_json::Value>(&body).expect("json") })
        }
        Err(e) => json!({ "status": 502, "cache": null, "body": { "error": e } }),
    };
    print!("{out}");
}
