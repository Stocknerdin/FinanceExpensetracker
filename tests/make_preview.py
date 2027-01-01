"""Builds index-no-signin.html: the tracker with a copy of your data inside, to look at a new version before it goes live.
   python tests/make_preview.py <finance-tracker-data.json> <output.html>
The output holds personal data: never put it in this repository. Nothing done in the preview is saved anywhere."""
import json, os, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src, out = sys.argv[1], os.path.abspath(sys.argv[2])
if os.path.normcase(out).startswith(os.path.normcase(root) + os.sep): sys.exit('Choose a place outside the GitHub folder: the file holds personal data.')
data = json.load(open(src, encoding='utf-8'))
(data.get('settings') or {}).get('ledger', {}).pop('key', None)              # no keys in a file that can be copied around
html = open(os.path.join(root, 'index.html'), encoding='utf-8').read()
blob = json.dumps(data, ensure_ascii=False).replace('<', '\\u003c').replace('\u2028', '\\u2028').replace('\u2029', '\\u2029')
boot = "<script>window.PFT_LOCAL=true;</script>\n<script>\nwindow.pftBoot = async function () { pftAuth.user = { displayName: 'Preview', emailAddress: 'nothing is saved', permissionId: 'preview' }; applyAppData(" + blob + "); pftEnterApp(); pftDrive.ready = false; };\n</script>\n"
pdf = ''.join('<script>' + open(os.path.join(root, f), encoding='utf-8').read() + '</script>\n' for f in ('pdf.js', 'pdf.worker.js'))      # the preview is one file
boot = pdf + boot
i = html.rindex('</body>')
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w', encoding='utf-8').write(html[:i] + boot + html[i:])
print('written', out)
