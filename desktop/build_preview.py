"""Create standalone pages. The Cocoa web view needs everything inline."""
from pathlib import Path
import re

def inline(directory, target):
    dist = Path(directory)
    html = (dist / 'index.html').read_text(encoding='utf-8')
    def embed(match):
        data = (dist / match[2].lstrip('/')).read_text(encoding='utf-8')
        if match[1] == 'script':
            return '<script type="module">' + data.replace('</script', '<\\/script') + '</script>'
        return '<style>' + data + '</style>'
    result, count = re.subn(r'<(script|link) (?:type="module"|rel="stylesheet")[^>]*?(?:src|href)="([^"]+)".*?>(?:</script>)?', embed, html)
    if count != 2 or '/assets/index-' in result:
        raise RuntimeError('Unexpected JavaScript or stylesheet output')
    Path(target).write_text(result, encoding='utf-8')
    print(target, len(result.encode('utf-8')), 'bytes')

inline("dist", "Vdrive-Glass.html")
inline("dist-native", "Vdrive-Native.html")
