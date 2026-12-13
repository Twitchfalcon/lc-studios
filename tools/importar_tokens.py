#!/usr/bin/env python3
"""
Envia UMA VEZ os tokens das 9 contas (3 canais x YouTube/Instagram/TikTok) para o Supabase.
Depois disso a coleta roda só na nuvem; este script não precisa ficar rodando.

Uso (no PC, só a biblioteca padrão do Python):
    python tools/importar_tokens.py tokens.json --url https://<ref>.supabase.co --key <chave publicável> --email voce@exemplo.com

- tokens.json segue o modelo tools/tokens.exemplo.json (NÃO versione esse arquivo; ele já está no .gitignore).
- A senha é pedida no terminal. Os tokens vão por HTTPS para a Edge Function accounts-admin,
  que os grava criptografados. Nada de token aparece na saída.
- Ao final, dispara uma consulta e mostra o resultado de cada plataforma.
"""
import argparse
import getpass
import json
import sys
import urllib.error
import urllib.request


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
    ap.add_argument("arquivo")
    ap.add_argument("--url", required=True)
    ap.add_argument("--key", required=True, help="chave publicável (sb_publishable_...) ou anon")
    ap.add_argument("--email", required=True)
    ap.add_argument("--sem-teste", action="store_true", help="não dispara a consulta depois de importar")
    a = ap.parse_args()
    base = a.url.rstrip("/")

    with open(a.arquivo, encoding="utf-8") as f:
        payload = json.load(f)
    def preenchida(x):
        vals = [x.get("access_token"), x.get("refresh_token")] + list((x.get("extra") or {}).values())
        return not any(str(v).startswith("COLE_") for v in vals if v is not None)
    payload = {"accounts": [x for x in payload.get("accounts", []) if preenchida(x)]}
    if not payload["accounts"]:
        sys.exit("Nenhuma conta preenchida no arquivo.")

    status, sess = call("POST", f"{base}/auth/v1/token?grant_type=password", {"apikey": a.key},
                        {"email": a.email, "password": getpass.getpass("Senha do Supabase Auth: ")})
    if status != 200 or "access_token" not in sess:
        sys.exit(f"Login falhou ({status}): {sess.get('error_description') or sess.get('msg') or sess}")
    auth = {"apikey": a.key, "Authorization": f"Bearer {sess['access_token']}"}

    status, res = call("POST", f"{base}/functions/v1/accounts-admin", auth, payload)
    if status != 200:
        sys.exit(f"Importação falhou ({status}): {res.get('error', res)}")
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
