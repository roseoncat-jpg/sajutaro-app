#!/usr/bin/env python3
"""build.py — 배포용 파일 두 개를 다시 만든다.

  1) downloads/운명상담실_미리보기.html
     CSS·JS 를 모두 안에 넣은 '한 파일' 미리보기.
     (예전에는 styles.css 를 <link> 로만 걸어 두어서, 파일 뷰어로 열면
      디자인이 빠진 기본 HTML 로 보였습니다. 그래서 <style> 로 직접 넣습니다.)
  2) downloads/사주타로_웹앱_PWA.zip
     sajutaro-pwa/ 폴더째 올릴 수 있는 배포 묶음 (vendor/ PDF 라이브러리 포함).
     검사용 파일이 든 tests/ 폴더는 넣지 않습니다.

실행:  python3 build.py            (이 폴더에서)
       python3 build.py --check    (만들지 않고 검사만)
"""
import base64
import os
import re
import sys
import zipfile

HERE = os.path.dirname(os.path.abspath(__file__))
DOWNLOADS = os.path.abspath(os.path.join(HERE, '..', '..', 'downloads'))
PREVIEW = os.path.join(DOWNLOADS, '운명상담실_미리보기.html')
ZIP = os.path.join(DOWNLOADS, '사주타로_웹앱_PWA.zip')

SCRIPTS = ['saju.js', 'tarot.js', 'prompts.js', 'report-text.js', 'report.js', 'brand.js', 'promo.js', 'landing.js', 'app.js']
# 📄 PDF 바로 저장 라이브러리(동봉) — 한 파일 미리보기에서도 PDF 저장이 되도록 함께 넣는다
VENDOR_SCRIPTS = ['vendor/html2canvas.min.js', 'vendor/jspdf.umd.min.js']
ZIP_SKIP_EXT = {'.pyc'}
ZIP_SKIP_NAMES = {'codes.txt', 'codes.json', 'build.py', 'tests', '__pycache__'}

# 랜딩페이지 대표 그림 — 한 파일 미리보기에서는 그림 파일을 함께 둘 수 없으니 data: 로 넣는다
HERO_ASSETS = ['hanok', 'tarot', 'plum', 'moon']
HERO_DIR = os.path.join(HERE, 'assets', 'landing')

# 타로 카드 앞면 78장(assets/tarot)도 같은 이유로 data: 로 넣는다
TAROT_DIR = os.path.join(HERE, 'assets', 'tarot')


def hero_assets_js():
    pairs = []
    for name in HERO_ASSETS:
        path = os.path.join(HERO_DIR, name + '.webp')
        with open(path, 'rb') as f:
            b64 = base64.b64encode(f.read()).decode('ascii')
        pairs.append("'%s':'data:image/webp;base64,%s'" % (name, b64))
    return 'window.__LANDING_HERO_ASSETS__={' + ','.join(pairs) + '};'


def tarot_assets_js():
    pairs = []
    for name in sorted(os.listdir(TAROT_DIR)):
        if not name.endswith('.webp'):
            continue
        with open(os.path.join(TAROT_DIR, name), 'rb') as f:
            b64 = base64.b64encode(f.read()).decode('ascii')
        pairs.append("'%s':'data:image/webp;base64,%s'" % (name[:-5], b64))
    if len(pairs) != 78:
        raise SystemExit('타로 카드 그림이 78장이 아닙니다: %d' % len(pairs))
    return 'window.__TAROT_CARD_IMAGES__={' + ','.join(pairs) + '};'


def read(name):
    with open(os.path.join(HERE, name), encoding='utf-8') as f:
        return f.read()


def strip_line(html, pattern):
    return re.sub(r'[ \t]*' + pattern + r'\s*\n', '', html)


def build_preview():
    html = read('index.html')
    css = read('styles.css')

    # styles.css 를 <head> 안 <style> 로 직접 넣는다 (이게 빠져 있어서 디자인이 안 먹었음)
    if '<link rel="stylesheet" href="styles.css"' not in html:
        raise SystemExit('index.html 에서 styles.css 링크를 찾지 못했습니다')
    html = re.sub(
        r'[ \t]*<link rel="stylesheet" href="styles\.css"\s*/?>',
        '<style>\n' + css + '\n</style>',
        html,
        count=1,
    )

    # 한 파일로 열면 함께 있지 않은 파일들 — 지워서 404 콘솔 오류를 남기지 않는다
    html = strip_line(html, r'<link rel="manifest"[^>]*>')
    html = strip_line(html, r'<link rel="icon"[^>]*>')
    html = strip_line(html, r'<link rel="apple-touch-icon"[^>]*>')

    for src in VENDOR_SCRIPTS:
        tag = '<script src="%s"></script>' % src
        if tag not in html:
            raise SystemExit('index.html 에서 %s script 태그를 찾지 못했습니다' % src)
        with open(os.path.join(HERE, src), encoding='utf-8') as f:
            body = f.read()
        if '</script' in body:
            raise SystemExit('%s 안에 </script> 가 있어 그대로 넣을 수 없습니다' % src)
        html = html.replace(tag, '<script>\n' + body + '\n</script>')

    for src in SCRIPTS:
        tag = '<script src="%s"></script>' % src
        if tag not in html:
            raise SystemExit('index.html 에서 %s script 태그를 찾지 못했습니다' % src)
        body = read(src)
        if '</script' in body:
            raise SystemExit('%s 안에 </script> 가 있어 그대로 넣을 수 없습니다' % src)
        if src == 'landing.js':
            body = hero_assets_js() + '\n' + body
        if src == 'app.js':
            body = tarot_assets_js() + '\n' + body
        html = html.replace(tag, '<script>\n' + body + '\n</script>')

    note = ('<!-- 운명상담실 단일 파일 미리보기 · 파일 보기(content://, file://)에서는 AI 연결이 '
            '브라우저 보안으로 막힐 수 있습니다. AI 풀이는 https:// 주소로 올려서 쓰세요. -->\n')
    html = html.replace('<!DOCTYPE html>\n', '<!DOCTYPE html>\n' + note, 1)

    # 확인: <style> 은 반드시 <head> 안에, </head> 보다 앞에 있어야 한다
    head_end = html.find('</head>')
    style_at = html.find('<style>')
    if style_at < 0 or head_end < 0 or style_at > head_end:
        raise SystemExit('<style> 이 <head> 안에 들어가지 않았습니다')
    if 'href="styles.css"' in html:
        raise SystemExit('미리보기에 styles.css 링크가 남아 있습니다')

    os.makedirs(DOWNLOADS, exist_ok=True)
    with open(PREVIEW, 'w', encoding='utf-8') as f:
        f.write(html)
    return PREVIEW, len(html.encode('utf-8'))


def build_zip():
    os.makedirs(DOWNLOADS, exist_ok=True)
    files = []
    for root, dirs, names in os.walk(HERE):
        dirs[:] = [d for d in sorted(dirs) if d not in ZIP_SKIP_NAMES and not d.startswith('.')]
        for n in sorted(names):
            if n in ZIP_SKIP_NAMES or n.startswith('.'):
                continue
            if os.path.splitext(n)[1] in ZIP_SKIP_EXT:
                continue
            full = os.path.join(root, n)
            rel = os.path.relpath(full, HERE)
            files.append((full, os.path.join('sajutaro-pwa', rel)))
    tmp = ZIP + '.tmp'
    with zipfile.ZipFile(tmp, 'w', zipfile.ZIP_DEFLATED) as z:
        for full, arc in files:
            z.write(full, arc)
    os.replace(tmp, ZIP)
    return ZIP, len(files)


def check():
    problems = []
    with open(PREVIEW, encoding='utf-8') as f:
        html = f.read()
    if '<style>' not in html[:html.find('</head>')]:
        problems.append('미리보기 <head> 안에 <style> 이 없음')
    if 'href="styles.css"' in html:
        problems.append('미리보기에 styles.css 링크가 남음')
    if '--bg:' not in html:
        problems.append('미리보기에 색 변수(--bg)가 없음')
    for src in SCRIPTS + VENDOR_SCRIPTS:
        if 'src="%s"' % src in html:
            problems.append('미리보기에 %s 가 바깥 파일로 남음' % src)
    if 'html2canvas' not in html or 'jsPDF' not in html:
        problems.append('미리보기에 PDF 저장 라이브러리가 안 들어감')
    if 'window.Saju' not in html or 'window.Tarot' not in html:
        problems.append('미리보기에 사주·타로 코드가 안 들어감')
    if 'window.Report' not in html or 'window.Brand' not in html:
        problems.append('미리보기에 분석지·브랜드 코드가 안 들어감')
    if 'window.Landing' not in html:
        problems.append('미리보기에 랜딩페이지 코드가 안 들어감')
    if 'window.__TAROT_CARD_IMAGES__' not in html:
        problems.append('미리보기에 타로 카드 그림이 안 들어감')
    return problems


if __name__ == '__main__':
    if '--check' in sys.argv:
        bad = check()
        print('\n'.join(bad) if bad else '미리보기 확인 통과')
        sys.exit(1 if bad else 0)
    p, n = build_preview()
    print('미리보기:', p, '(%d bytes)' % n)
    z, c = build_zip()
    print('PWA zip:', z, '(%d files)' % c)
    bad = check()
    if bad:
        print('\n'.join(bad))
        sys.exit(1)
