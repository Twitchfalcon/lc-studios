#!/usr/bin/env python3
"""Master Voice System — Curiosidades em Papel (PT-BR)

Replicates the exact voice, acoustic mastering chain, and word-level timing
pipeline from Episode 01 (voz-gravada) across every future video.

Commands:
  python narrate.py status
      Show acoustic DNA, VoiceStudio status, and saved profile ID.

  python narrate.py register-voicestudio
      Upload clone_ref_8s.wav + transcript to local VoiceStudio (POST /profiles)
      creating the dedicated cloned voice profile "Voz Mestre Papel (PT-BR)"
      and saving its profile_id into voice_profile.json.

  python narrate.py apply <audio_file> <project_dir> [--speed 1.05]
      Master ANY take of the master voice (EQ + pause trimming + -14 LUFS)
      and align word-by-word against <project_dir>/script.txt using luis-alcorta/tools/tts.py.

  python narrate.py pull-latest <project_dir> [--speed 1.05]
      Automatically grab the newest generated audio from VoiceStudio's /history,
      master it with the channel chain, and align word timestamps for <project_dir>.

  python narrate.py synth <project_dir> [--speed 1.05]
      Synthesize <project_dir>/script.txt directly via the registered VoiceStudio
      cloned profile (if VoiceStudio is open), then master and align every word.
"""
import json
import os
import shutil
import subprocess
import sys
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
PROFILE_PATH = HERE / 'voice_profile.json'
SKILL_DIR = Path.home() / '.gemini' / 'config' / 'skills' / 'luis-alcorta'
VENV_PY = SKILL_DIR / '.venv' / 'Scripts' / 'python.exe'
PY_BIN = str(VENV_PY if VENV_PY.exists() else sys.executable)


def load_profile():
    return json.loads(PROFILE_PATH.read_text(encoding='utf-8'))


def save_profile(data):
    PROFILE_PATH.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


def vs_url(prof):
    return str(prof.get('voicestudio', {}).get('url') or 'http://127.0.0.1:3900').rstrip('/')


def vs_health(url):
    try:
        with urllib.request.urlopen(f'{url}/health', timeout=3) as r:
            return json.loads(r.read().decode('utf-8'))
    except Exception:
        return None


def cmd_status():
    prof = load_profile()
    url = vs_url(prof)
    health = vs_health(url)
    print(f"Profile      : {prof['profile_name']} ({prof['channel']})")
    print(f"Master ref   : {HERE / prof['files']['master_full']}")
    print(f"Clone sample : {HERE / prof['files']['clone_ref_short']} (8.6s, 24kHz mono WAV)")
    print(f"Mastering    : highpass {prof['mastering_chain']['highpass_hz']}Hz, speed x{prof['mastering_chain']['playback_speed']}, -14 LUFS")
    print(f"VoiceStudio  : {'ONLINE ' + json.dumps(health) if health else 'OFFLINE (' + url + ')'}")
    print(f"VS Profile ID: {prof['voicestudio'].get('profile_id') or '(not registered yet — run register-voicestudio)'}")


def _multipart_upload(url, fields, file_field, file_path, mime='audio/wav'):
    boundary = '----PaperCutVoiceBoundary7a3c9e'
    parts = []
    for k, v in fields:
        parts.append(
            f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode('utf-8')
        )
    parts.append(
        f'--{boundary}\r\nContent-Disposition: form-data; name="{file_field}"; filename="{file_path.name}"\r\nContent-Type: {mime}\r\n\r\n'.encode('utf-8')
    )
    parts.append(file_path.read_bytes())
    parts.append(f'\r\n--{boundary}--\r\n'.encode('utf-8'))
    body = b''.join(parts)
    req = urllib.request.Request(
        url, data=body, headers={'Content-Type': f'multipart/form-data; boundary={boundary}'}
    )
    with urllib.request.urlopen(req, timeout=60) as resp:
        return json.loads(resp.read().decode('utf-8'))


def cmd_register_voicestudio():
    prof = load_profile()
    url = vs_url(prof)
    if not vs_health(url):
        sys.exit(f'VoiceStudio está offline em {url}. Abra o VoiceStudio e rode novamente.')
    wav = HERE / prof['files']['clone_ref_short']
    ref_txt = (HERE / prof['files']['clone_ref_short_text']).read_text(encoding='utf-8').strip()
    name = prof['profile_name']

    # Check if profile with same name already exists
    with urllib.request.urlopen(f'{url}/profiles', timeout=10) as r:
        existing = json.loads(r.read().decode('utf-8'))
    if isinstance(existing, dict):
        existing = existing.get('profiles') or existing.get('value') or []
    for item in existing:
        if str(item.get('name', '')).strip().lower() == name.lower():
            pid = item['id']
            prof['voicestudio']['profile_id'] = pid
            save_profile(prof)
            print(f'Perfil já existente no VoiceStudio: {name} (id={pid})')
            return pid

    # Create profile via VoiceStudio /profiles endpoint
    res = _multipart_upload(
        f'{url}/profiles',
        [
            ('name', name),
            ('language', 'Portuguese (Brazil)'),
            ('ref_text', ref_txt),
            ('description', 'Voz mestre replicável do canal Curiosidades em Papel (gerada a partir do Ep. 01)'),
        ],
        'audio',
        wav,
    )
    pid = res.get('id') or res.get('profile_id')
    if not pid:
        sys.exit(f'Resposta inesperada do VoiceStudio ao criar perfil: {res}')
    prof['voicestudio']['profile_id'] = pid
    save_profile(prof)
    print(f'Perfil clonado criado no VoiceStudio: {name} (id={pid})')
    return pid


def preclean_audio(src_audio: Path, dst_audio: Path, prof: dict):
    """Apply channel high-pass + gentle vocal presence polish before tts.py pause-trim & -14 LUFS."""
    hp = prof['mastering_chain'].get('highpass_hz', 80)
    eq = prof['mastering_chain'].get('presence_eq', 'equalizer=f=3200:t=q:w=1.2:g=1.5')
    af = f'highpass=f={hp},{eq}'
    subprocess.run(
        ['ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', '-i', str(src_audio), '-af', af, '-ac', '1', '-ar', '44100', '-b:a', '192k', str(dst_audio)],
        check=True,
    )


def cmd_apply(audio_path: str, project_dir: str, speed: float | None = None):
    prof = load_profile()
    src = Path(audio_path).resolve()
    proj = Path(project_dir).resolve()
    if not src.exists():
        sys.exit(f'Arquivo de áudio não encontrado: {src}')
    if not proj.exists():
        sys.exit(f'Projeto não encontrado: {proj}')
    spd = speed if speed is not None else float(prof['mastering_chain']['playback_speed'])
    gap = float(prof['mastering_chain']['target_pause_gap_s'])
    tmp_clean = proj / 'vo_raw' / 'preclean.mp3'
    tmp_clean.parent.mkdir(parents=True, exist_ok=True)
    preclean_audio(src, tmp_clean, prof)
    cmd = [
        PY_BIN,
        str(SKILL_DIR / 'tools' / 'tts.py'),
        str(proj),
        '--provider', 'file',
        '--audio', str(tmp_clean),
        '--speed', str(spd),
        '--gap', str(gap),
    ]
    subprocess.run(cmd, check=True)
    print(f'Voz mestre aplicada e alinhada em {proj / "audio" / "vo.mp3"}')


def cmd_pull_latest(project_dir: str, speed: float | None = None):
    prof = load_profile()
    url = vs_url(prof)
    if not vs_health(url):
        sys.exit(f'VoiceStudio está offline em {url}. Abra o VoiceStudio primeiro.')
    with urllib.request.urlopen(f'{url}/history', timeout=10) as r:
        data = json.loads(r.read().decode('utf-8'))
    items = data if isinstance(data, list) else (data.get('value') or data.get('items') or [])
    if not items:
        sys.exit('Nenhum áudio encontrado no histórico do VoiceStudio.')
    latest = sorted(items, key=lambda x: float(x.get('created_at', 0)), reverse=True)[0]
    aid = latest['id']
    proj = Path(project_dir).resolve()
    dl = proj / 'vo_raw' / f'vs_{aid}.wav'
    dl.parent.mkdir(parents=True, exist_ok=True)
    with urllib.request.urlopen(f'{url}/audio/{aid}.wav', timeout=60) as r:
        dl.write_bytes(r.read())
    print(f'Baixado último áudio do VoiceStudio ({aid}, {latest.get("duration_seconds", "?")}s) -> {dl.name}')
    cmd_apply(str(dl), str(proj), speed=speed)


def cmd_synth(project_dir: str, speed: float | None = None):
    prof = load_profile()
    url = vs_url(prof)
    if not vs_health(url):
        sys.exit(f'VoiceStudio está offline em {url}. Abra o VoiceStudio ou use "narrate.py apply <audio> <proj>".')
    pid = prof['voicestudio'].get('profile_id') or cmd_register_voicestudio()
    proj = Path(project_dir).resolve()
    spd = speed if speed is not None else float(prof['mastering_chain']['playback_speed'])
    cmd = [
        PY_BIN,
        str(SKILL_DIR / 'tools' / 'tts.py'),
        str(proj),
        '--provider', 'voicestudio',
        '--voice', str(pid),
        '--speed', str(spd),
    ]
    subprocess.run(cmd, check=True)


def main():
    a = sys.argv[1:]
    if not a or a[0] in ('-h', '--help'):
        print(__doc__)
        return
    spd = float(a[a.index('--speed') + 1]) if '--speed' in a else None
    if a[0] == 'status':
        cmd_status()
    elif a[0] == 'register-voicestudio':
        cmd_register_voicestudio()
    elif a[0] == 'apply' and len(a) >= 3:
        cmd_apply(a[1], a[2], speed=spd)
    elif a[0] == 'pull-latest' and len(a) >= 2:
        cmd_pull_latest(a[1], speed=spd)
    elif a[0] == 'synth' and len(a) >= 2:
        cmd_synth(a[1], speed=spd)
    else:
        print(__doc__)
        sys.exit(1)


if __name__ == '__main__':
    main()
