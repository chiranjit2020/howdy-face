/**
 * Content Security Policy for pages. Scripts run only with this request's nonce
 * ('strict-dynamic' lets those scripts load the app's own chunks), so an injected
 * <script> cannot run even if some text slipped through escaping.
 *
 * 'wasm-unsafe-eval' lets the Touch up effect compile its WebAssembly (served from this
 * site); it does not allow eval() or any script without the nonce.
 *
 * Styles keep 'unsafe-inline': React and LiveKit set style attributes, which nonces
 * cannot cover. Injected CSS cannot run code; the risk accepted is limited to
 * visual tampering.
 */
export function buildCsp(opts: { nonce: string; livekitUrl?: string; host: string; dev: boolean }): string {
  // LiveKit Cloud routes each client to a regional host under *.livekit.cloud.
  const media = opts.livekitUrl ? "wss://*.livekit.cloud https://*.livekit.cloud" : `wss://${opts.host}`;
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${opts.nonce}' 'strict-dynamic' 'wasm-unsafe-eval'${opts.dev ? " 'unsafe-eval'" : ""}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "media-src 'self' blob:",
    "font-src 'self'",
    `connect-src 'self' ${media}${opts.dev ? " ws:" : ""}`,
    "worker-src 'self' blob:",
    "object-src 'none'",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
  ].join("; ");
}
