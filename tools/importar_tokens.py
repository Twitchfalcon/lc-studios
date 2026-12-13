#!/usr/bin/env python3
"""
Envia os tokens das 9 contas (3 canais x YouTube/Instagram/TikTok) para o Supabase, lendo direto os
arquivos que o sistema do PC já usa em  ~/.gemini/config/<canal>/ :
    youtube_token.json · instagram_token.json · tiktok_token.json + tiktok_client_secret.json
Os arquivos do PC NÃO são alterados. Depois disso a coleta roda só na nuvem.

    python tools/importar_tokens.py --conferir                       # só mostra o que encontrou (sem segredos)
    python importar_tokens_supabase.py --email voce@exemplo.com      # pede a senha do Supabase Auth

Pode rodar de novo quando quiser (ex.: depois de reconectar uma conta no PC): sobrescreve só as contas lidas.
Também aceita um JSON no formato de tools/tokens.exemplo.json:  --arquivo tokens.json
"""
from __future__ import annotations

import argparse
import getpass
import json
import sys
import urllib.error
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

CONFIG = Path.home() / ".gemini" / "config"
CANAIS = {
    "linhas-de-fronteira": ["linhas-de-fronteira"],
    "fatos-em-papel": ["fatos-em-papel", "canal-2"],
    "fatosnalousa": ["fatosnalousa"],
}


def _ler(p: Path) -> dict | None:
    try:
        return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else None
    except (OSError, ValueError):
        return None


def _iso(v) -> str | None:
    """Aceita epoch (s ou ms) ou texto ISO; devolve ISO UTC."""
    if v in (None, "", 0):
        return None
    try:
        if isinstance(v, (int, float)) or str(v).replace(".", "", 1).isdigit():
            n = float(v)
            return datetime.fromtimestamp(n / 1000 if n > 1e12 else n, tz=timezone.utc).isoformat()
        d = datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        return (d if d.tzinfo else d.replace(tzinfo=timezone.utc)).isoformat()
    except (ValueError, OSError):
        return None


def contas_do_pc() -> tuple[list[dict], list[str]]:
    contas, avisos = [], []
    for canal, pastas in CANAIS.items():
        pasta = next((CONFIG / p for p in pastas if (CONFIG / p).is_dir()), None)
        if not pasta:
            avisos.append(f"{canal}: pasta não encontrada em {CONFIG}")
            continue
        yt = _ler(pasta / "youtube_token.json")
        if yt and (yt.get("refresh_token") or yt.get("token")):
            contas.append({
                "channel_id": canal, "platform": "youtube", "auth_flow": "google_oauth",
                "access_token": yt.get("token"), "refresh_token": yt.get("refresh_token"),
                "access_expires_at": _iso(yt.get("expiry")),
                "client_id": yt.get("client_id"), "client_secret": yt.get("client_secret"),
                "scopes": yt.get("scopes") or [],
            })
        else:
            avisos.append(f"{canal}/youtube: sem youtube_token.json")

        ig = _ler(pasta / "instagram_token.json")
        if ig and ig.get("access_token"):
            host = ig.get("graph_host") or "graph.facebook.com"
            extra = {k: ig[k] for k in ("ig_user_id", "graph_host", "api_version", "username") if ig.get(k)}
            contas.append({
                "channel_id": canal, "platform": "instagram",
                "auth_flow": "instagram_login" if "instagram.com" in host else "facebook_login",
                "access_token": ig["access_token"],
                "access_expires_at": _iso(ig.get("expires_at") or ig.get("expires_on") or ig.get("expiry")),
                "client_id": ig.get("app_id") or ig.get("client_id"),
                "client_secret": ig.get("app_secret") or ig.get("client_secret"),
                "extra": extra,
            })
        else:
            avisos.append(f"{canal}/instagram: sem instagram_token.json")

        tk = _ler(pasta / "tiktok_token.json")
        cl = _ler(pasta / "tiktok_client_secret.json") or {}
        if tk and (tk.get("access_token") or tk.get("refresh_token")):
            contas.append({
                "channel_id": canal, "platform": "tiktok", "auth_flow": "tiktok_oauth",
                "access_token": tk.get("access_token"), "refresh_token": tk.get("refresh_token"),
                "access_expires_at": _iso(tk.get("expires_at")),
                "refresh_expires_at": _iso(tk.get("refresh_expires_at")),
                "client_id": cl.get("client_key"), "client_secret": cl.get("client_secret"),
                "scopes": [s for s in str(tk.get("scope") or "").split(",") if s],
            })
        else:
            avisos.append(f"{canal}/tiktok: sem tiktok_token.json")
    return contas, avisos


def resumo(c: dict) -> str:
    tem = [k for k in ("access_token", "refresh_token", "client_id", "client_secret") if c.get(k)]
    exp = c.get("access_expires_at") or "validade desconhecida"
    return f"{c['channel_id']}/{c['platform']} ({c['auth_flow']}) · tem: {', '.join(tem) or 'nada'} · expira: {exp}"


def call(method, url, headers, body=None, timeout=150):
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(url, data=data, method=method, headers={"Content-Type": "application/json", **headers})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read() or b"{}")
        except ValueError:
            return e.code, {}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--conferir", action="store_true", help="só lista o que foi encontrado; não envia nada")
    ap.add_argument("--arquivo", help="usar um JSON no formato de tools/tokens.exemplo.json em vez de ~/.gemini/config")
    ap.add_argument("--url", default="https://ufcarqmpnxdugpmmyoiy.supabase.co")
    ap.add_argument("--key", default="sb_publishable_AqIb5rQ8V7S1V_p1R4531g_qKg4kCKc",
                    help="chave publicável (sb_publishable_...) ou anon")
    ap.add_argument("--email")
    ap.add_argument("--sem-teste", action="store_true", help="não dispara a consulta depois de importar")
    a = ap.parse_args()

    if a.arquivo:
        dados = json.loads(Path(a.arquivo).read_text(encoding="utf-8"))
        contas = [x for x in dados.get("accounts", [])
                  if not any(str(v).startswith("COLE_") for v in
                             [x.get("access_token"), x.get("refresh_token")] + list((x.get("extra") or {}).values()) if v)]
        avisos = []
    else:
        contas, avisos = contas_do_pc()

    print(f"Contas encontradas: {len(contas)}")
    for c in contas:
        print("  " + resumo(c))
    for w in avisos:
        print("  AVISO " + w)
    if a.conferir:
        return
    if not contas:
        sys.exit("Nada para enviar.")
    if not (a.url and a.key and a.email):
        sys.exit("Informe --email (ou use --conferir).")
    base = a.url.rstrip("/")

    status, sess = call("POST", f"{base}/auth/v1/token?grant_type=password", {"apikey": a.key},
                        {"email": a.email, "password": getpass.getpass("Senha do Supabase Auth: ")})
    if status != 200 or "access_token" not in sess:
        sys.exit(f"Login falhou ({status}): {sess.get('error_description') or sess.get('msg') or 'verifique e-mail e senha'}")
    auth = {"apikey": a.key, "Authorization": f"Bearer {sess['access_token']}"}

    status, res = call("POST", f"{base}/functions/v1/accounts-admin", auth, {"accounts": contas})
    if status != 200:
        sys.exit(f"Importação falhou ({status}): {res.get('error', res)}")
    print("\nImportação:")
    for r in res["results"]:
        print(("  OK    " if r["ok"] else "  ERRO  ") + r["account"] + ("" if r["ok"] else f" — {r['error']}"))

    if a.sem_teste:
        return
    print("\nConsultando as APIs pela nuvem...")
    status, sync = call("POST", f"{base}/functions/v1/sync-metrics", auth, {"trigger": "manual"})
    if status == 429:
        print(f"  Limite de frequência: tente de novo em {sync.get('retryAfter')} s.")
        return
    if status != 200:
        sys.exit(f"Consulta falhou ({status}): {sync.get('error', sync)}")
    print(f"  {sync['okCount']} ok · {sync['errorCount']} com erro · {sync['skippedCount']} sem token")
    for e in sync.get("errors", []):
        print(f"  ERRO  {e['channel']} / {e['platform']} ({e['stage']}): {e['message']}")


if __name__ == "__main__":
    main()
