import { NextResponse } from 'next/server';

/**
 * Web apagada el 2026-12-30 a pedido de Carlos: RentFlow no opera y su línea de WhatsApp es de
 * Cauceo. Todas las rutas (portada, fichas, descarga y panel) responden 410 para que Google las
 * quite. Los anuncios siguen en la base. Para volver a abrirla: borrar este archivo y publicar.
 */
export const config = { matcher: '/:path*' };

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Site closed</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;font:16px/1.5 system-ui,sans-serif;color:#333;background:#fafafa"><p style="padding:24px;text-align:center">This site is closed.</p></body></html>`;

export function middleware() {
  return new NextResponse(PAGE, {
    status: 410,
    headers: { 'content-type': 'text/html; charset=utf-8', 'x-robots-tag': 'noindex', 'cache-control': 'no-store' },
  });
}
