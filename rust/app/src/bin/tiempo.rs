//! Cuánto tarda cada parte de /api/vix con el JSON real de 20 años: `cargo run --release --bin tiempo -- casos/vix-20y.json`.
use std::time::Instant;

fn main() {
    let a: Vec<String> = std::env::args().collect();
    let texto = std::fs::read_to_string(&a[1]).expect("archivo");
    let n = 50;
    let t = Instant::now();
    let mut largo = 0;
    for _ in 0..n {
        largo += invirtiendoo_rs::vix::completo(&texto).expect("ok").len();
    }
    println!(
        "completo: {:.2} ms por llamada ({} bytes)",
        t.elapsed().as_secs_f64() * 1000.0 / n as f64,
        largo / n
    );
    let t = Instant::now();
    for _ in 0..n {
        let _: serde_json::Value = serde_json::from_str(&texto).expect("json");
    }
    println!(
        "solo leer como Value: {:.2} ms",
        t.elapsed().as_secs_f64() * 1000.0 / n as f64
    );
}
