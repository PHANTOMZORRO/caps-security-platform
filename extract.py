import re

with open('original_prompt.txt', 'r', encoding='utf-8') as f:
    html = f.read()

m = re.search(r'<div id="prompt"[^>]*>(.*?)</div>', html, re.DOTALL)
if m:
    text = m.group(1)
    text = text.replace('<br>', '\n').replace('&lt;', '<').replace('&gt;', '>').replace('&amp;', '&')
    # It might also just have literal newlines or inner tags
    text = re.sub(r'<[^>]+>', '', text)
    with open('clean_prompt.txt', 'w', encoding='utf-8') as f:
        f.write(text)
else:
    print("Not found")
