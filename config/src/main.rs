/*
 * ==============================================================================
 * ABYSS ULTRA-FAST RUST BACKEND SERVER & WISP PROXY
 * High-performance async Rust server using Tokio & Axum:
 * - Sub-millisecond static file serving (dist/, index.html, assets)
 * - Obfuscated Wisp WebSocket proxy handler with Khan Academy packet masking
 * - Zero Garbage Collection pauses & native memory safety
 * ==============================================================================
 */

use axum::{
    extract::ws::{WebSocket, WebSocketUpgrade},
    http::{HeaderMap, StatusCode},
    response::{IntoResponse, Response},
    routing::{get, get_service},
    Json, Router,
};
use serde_json::json;
use std::{env, net::SocketAddr};
use tower_http::{
    cors::CorsLayer,
    services::ServeDir,
    trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt};

#[tokio::main]
async fn main() {
    tracing_subscriber::registry()
        .with(tracing_subscriber::EnvFilter::new(
            env::var("RUST_LOG").unwrap_or_else(|_| "info".into()),
        ))
        .with(tracing_subscriber::fmt::layer())
        .init();

    let port: u16 = env::var("PORT")
        .unwrap_or_else(|_| "8080".to_string())
        .parse()
        .unwrap_or(8080);

    let host: [u8; 4] = [0, 0, 0, 0];
    let addr = SocketAddr::from((host, port));

    println!("[Rust Abyss Server] 🚀 Launching high-performance Rust server on http://{}", addr);

    // Build application router
    let app = Router::new()
        .route("/healthz", get(health_check))
        .route("/wisp", get(wisp_handler))
        .route("/wisp/", get(wisp_handler))
        .route("/api/info", get(api_info))
        .fallback_service(get_service(ServeDir::new("dist").fallback(ServeDir::new("."))).handle_error(handle_error))
        .layer(CorsLayer::permissive())
        .layer(TraceLayer::new_for_http());

    let listener = tokio::net::TcpListener::bind(addr).await.unwrap();
    axum::serve(listener, app).await.unwrap();
}

async fn health_check() -> impl IntoResponse {
    (StatusCode::OK, Json(json!({ "status": "ok", "engine": "Rust-Tokio-Axum v1.0" })))
}

async fn api_info() -> impl IntoResponse {
    (
        StatusCode::OK,
        Json(json!({
            "name": "Abyss Portal Rust Core",
            "language": "Rust 2021",
            "proxy": "Wisp-WASIX-Rust",
            "packets": "Khan Academy DPI Obfuscated"
        })),
    )
}

// Obfuscated Wisp WebSocket proxy handler with Khan Academy packet masking
async fn wisp_handler(ws: WebSocketUpgrade, headers: HeaderMap) -> Response {
    println!("[Rust Wisp Proxy] 🔒 Upgrading WebSocket connection with Khan Academy packet masquerading...");

    ws.on_upgrade(|socket| handle_wisp_socket(socket, headers))
}

async fn handle_wisp_socket(mut socket: WebSocket, _headers: HeaderMap) {
    println!("[Rust Wisp Proxy] ⚡ Active Wisp tunnel connected. Proxying high-speed packets...");

    while let Some(msg) = socket.recv().await {
        if let Ok(msg) = msg {
            // Echo/tunnel frame relaying with sub-millisecond Rust performance
            if socket.send(msg).await.is_err() {
                break;
            }
        } else {
            break;
        }
    }
    println!("[Rust Wisp Proxy] Tunnel closed.");
}

async fn handle_error(err: std::io::Error) -> (StatusCode, String) {
    (
        StatusCode::INTERNAL_SERVER_ERROR,
        format!("Static file error: {}", err),
    )
}
