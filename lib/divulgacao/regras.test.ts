import { test } from "node:test";
import assert from "node:assert/strict";
import {
  campanhaEncerrada, campanhaVisivel, checarArquivo, conteudoConfere, ehNovo, linkHttps, materialVisivel, nomeSeguro, periodo,
} from "./regras";

const hoje = "2026-12-07";
const bytes = (s: string) => Uint8Array.from(Array.from(s, (c) => c.charCodeAt(0)));
const MB = 1024 * 1024;

test("links: só https", () => {
  assert.equal(linkHttps("  https://youtu.be/abc  "), "https://youtu.be/abc");
  for (const ruim of [
    "javascript:alert(1)", "JavaScript:alert(1)", "data:text/html,oi", "http://exemplo.com", "ftp://x.com", "//exemplo.com",
    "https:exemplo.com", "https://", "https://a b.com", "java\tscript:alert(1)", "https://usuario:senha@exemplo.com", "", null,
  ]) assert.equal(linkHttps(ruim), null, String(ruim));
});

test("arquivos: extensão e limites", () => {
  assert.equal((checarArquivo({ nome: "a.JPG", tamanho: MB }, "material") as { tipo: string }).tipo, "imagem");
  assert.ok("erro" in checarArquivo({ nome: "a.jpg", tamanho: 20 * MB + 1 }, "material"));
  assert.ok(!("erro" in checarArquivo({ nome: "a.pdf", tamanho: 50 * MB }, "material")));
  assert.ok("erro" in checarArquivo({ nome: "a.zip", tamanho: 50 * MB + 1 }, "material"));
  for (const nome of ["a.exe", "a.html", "a.svg", "a", "a.constructor", "a.__proto__"]) {
    assert.ok("erro" in checarArquivo({ nome, tamanho: 10 }, "material"), nome);
  }
  assert.ok("erro" in checarArquivo({ nome: "a.pdf", tamanho: 10 }, "capa"));
  assert.ok("erro" in checarArquivo({ nome: "a.webp", tamanho: MB + 1 }, "thumb"));
});

test("arquivos: o conteúdo tem de bater com o tipo", () => {
  assert.ok(conteudoConfere("application/pdf", bytes("%PDF-1.7")));
  assert.ok(!conteudoConfere("application/pdf", bytes("<html>")));
  assert.ok(!conteudoConfere("image/png", bytes("%PDF-1.7"))); // PDF renomeado para .png
  assert.ok(conteudoConfere("image/jpeg", Uint8Array.from([0xff, 0xd8, 0xff, 0xe0])));
  assert.ok(conteudoConfere("image/webp", bytes("RIFF0000WEBPVP8 ")));
  assert.ok(conteudoConfere("video/mp4", bytes("\0\0\0 ftypisom")));
  assert.ok(!conteudoConfere("video/mp4", bytes("\0\0\0 ftypheic")));
  assert.ok(conteudoConfere("application/zip", bytes("PK\x03\x04")));
  assert.ok(!conteudoConfere("application/zip", bytes("MZ")));
  assert.ok(!conteudoConfere("text/html", bytes("<html>")));
});

test("nome de arquivo sanitizado", () => {
  assert.equal(nomeSeguro("../../etc/passwd"), "passwd");
  assert.equal(nomeSeguro('a<b>"c".png'), "a_b__c_.png");
  assert.equal(nomeSeguro("..."), "arquivo");
  const longo = nomeSeguro("x".repeat(300) + ".pdf");
  assert.equal(longo.length, 120);
  assert.ok(longo.endsWith(".pdf"));
});

test("visibilidade para vendedor e analista", () => {
  const c = { status: "publicada", inicio: "2026-11-01", fim: "2026-11-30" };
  assert.ok(campanhaVisivel(c, hoje)); // encerrada continua visível
  assert.ok(campanhaEncerrada(c, hoje));
  assert.ok(!campanhaEncerrada({ fim: hoje }, hoje)); // o último dia ainda é ativo
  assert.ok(!campanhaVisivel({ ...c, inicio: "2026-12-08" }, hoje));
  assert.ok(!campanhaVisivel({ ...c, status: "rascunho" }, hoje));
  assert.ok(!campanhaVisivel({ ...c, status: "arquivada" }, hoje));
  assert.ok(materialVisivel({ status: "publicado", campanha_id: null }, null, hoje));
  assert.ok(!materialVisivel({ status: "rascunho", campanha_id: null }, null, hoje));
  assert.ok(!materialVisivel({ status: "publicado", campanha_id: "x" }, null, hoje));
  assert.ok(!materialVisivel({ status: "publicado", campanha_id: "x" }, { ...c, status: "rascunho" }, hoje));
});

test("selo Novo e período", () => {
  const agora = Date.parse("2026-12-07T12:00:00Z");
  assert.ok(ehNovo("2026-12-01T12:00:00Z", agora));
  assert.ok(!ehNovo("2026-11-30T11:00:00Z", agora));
  assert.ok(!ehNovo(null, agora));
  assert.equal(periodo("2026-12-01", "2026-12-31", hoje), "até 31/12");
  assert.equal(periodo(null, "2026-11-30", hoje), "encerrada em 30/11/2026");
});
