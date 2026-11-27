from pathlib import Path
from html.parser import HTMLParser
import re

ROOT = Path(__file__).resolve().parents[1]

class DocumentCheck(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = []
        self.local_assets = []
        self.buttons = []
        self.views = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if attrs.get('id'):
            self.ids.append(attrs['id'])
        if tag in {'script', 'link'}:
            ref = attrs.get('src') or attrs.get('href')
            if ref and not ref.startswith(('https://', 'http://', 'data:', '#')):
                self.local_assets.append(ref)
        if tag == 'button':
            self.buttons.append(attrs)
        if attrs.get('data-view'):
            self.views.append(attrs['data-view'])

html = (ROOT / 'index.html').read_text(encoding='utf-8')
js = (ROOT / 'app.js').read_text(encoding='utf-8')
css = (ROOT / 'styles.css').read_text(encoding='utf-8')
runner = (ROOT / 'run.command').read_text(encoding='utf-8')
parser = DocumentCheck()
parser.feed(html)

assert len(parser.ids) == len(set(parser.ids)), 'Duplicate HTML id attributes found'
for asset in parser.local_assets:
    assert (ROOT / asset).is_file(), f'Missing local asset: {asset}'
assert '<html lang="ru">' in html and 'name="viewport"' in html
assert len(parser.views) == 6 and set(parser.views) == {'dashboard','rooms','bookings','clients','analytics','settings'}
assert all('Hotel One' not in ref for ref in parser.local_assets)
assert not re.search(r'<script(?![^>]*src=)', html, re.I), 'Inline script detected; keep code in app.js'

# Every explicit UI action must map to a delegated click handler.
declared_actions = set(re.findall(r'data-action="([^"]+)"', html + '\n' + js))
handled_actions = set(re.findall(r"case '([^']+)':?", js))
missing_actions = sorted(declared_actions - handled_actions)
assert not missing_actions, f'Unmapped UI actions: {missing_actions}'

# Every dynamically generated form must map to the submit dispatcher.
form_types = set(re.findall(r'data-form="([^"]+)"', js))
submit_block = js[js.find("document.addEventListener('submit'"):js.find("document.addEventListener('input'")]
handled_forms = set(re.findall(r"case '([^']+)':", submit_block))
assert form_types == {'room','client','booking','payment','hotel'}, f'Unexpected form set: {form_types}'
assert not (form_types - handled_forms), f'Unmapped forms: {sorted(form_types - handled_forms)}'

# All static buttons must be interactive: action, navigation, submit, or explicit mobile menu.
for button in parser.buttons:
    has_route = bool(button.get('data-action') or button.get('data-view'))
    is_submit = button.get('type') == 'submit'
    is_mobile_toggle = button.get('id') == 'mobile-menu'
    assert has_route or is_submit or is_mobile_toggle, f'Inert static button: {button}'

# Verify core domain rules are present in the runtime, not only in test data.
required_fragments = [
    'const MIN_AGE = 18', 'function saveRoom(', 'function saveClient(',
    'function saveBooking(', 'function addPayment(', 'function checkInBooking(',
    'function checkOutBooking(', 'function cancelBooking(', 'function bookingOverlaps(',
    'function isRoomAvailable(', 'function exportJSON(', 'async function handleImportFile(',
    'function saveHotelSettings(', 'localStorage.setItem(STORAGE_KEY'
]
for fragment in required_fragments:
    assert fragment in js, f'Missing required implementation: {fragment}'
assert 'checked_out' in js and 'paymentHistory' in js
assert 'data-action="new-room"' in js and 'data-action="new-client"' in js
assert 'data-action="room-details"' in js and 'data-action="client-details"' in js
assert 'data-action="booking-details"' in js
assert 'min="18"' in js or 'MIN_AGE' in js
assert 'addDaysISO(booking.checkIn, Number(booking.days) || 1)' in js
assert 'checkIn < todayISO()' in js

# Parse stylesheet with tinycss2 when available; otherwise perform a safe structural check.
try:
    import tinycss2
    rules = tinycss2.parse_stylesheet(css, skip_whitespace=True, skip_comments=True)
    errors = [rule for rule in rules if rule.type == 'error']
    assert not errors, f'CSS parsing errors: {errors}'
except ImportError:
    assert css.count('{') == css.count('}'), 'CSS braces are unbalanced'

assert 'Hotel One' in (ROOT / 'README.md').read_text(encoding='utf-8')
assert (ROOT / 'QA_REPORT.md').is_file()
assert (ROOT / 'tests' / 'smoke.test.cjs').is_file()
assert (ROOT / 'run.command').stat().st_mode & 0o111, 'run.command must be executable'
assert runner.startswith('#!/bin/bash') and 'python3 -m http.server' in runner and 'open "$URL"' in runner
print(
    f'PASS: {len(parser.ids)} unique HTML IDs; {len(parser.local_assets)} local assets; '
    f'{len(declared_actions)} click actions mapped; {len(form_types)} forms mapped; '
    f'{len(parser.buttons)} static buttons interactive; CSS parsed; launch script valid'
)
