# Standing rule from the owner: no personal data in this repository

This repository is public. It holds the app's code only. The owner's finances stay in their own Google Drive.

Never put any of these in a file, comment, test, example text, screenshot, commit message, branch or tag name:

- real names, email addresses, phone numbers, addresses, ID numbers
- real balances, loan terms, bills, salaries, transactions, or account and card numbers (last 4 digits too)
- passwords, tokens, API keys, the Portfolio Ledger key
- tracker data files, backups, exported statements, real emails, or `.bundle` copies of the old history

So:

- Use invented figures and `example.com` addresses in tests and examples.
- Never correct the owner's data with code that contains their figures. Correct it inside the app, or make a general fix.
- If the owner sends a screenshot or an email, do not copy its details into the repository.
- Commit with a no-reply address, never the owner's own.
- Before every commit, read the diff for personal data and run `node tests/run.js private`. If it fails, remove the data; do not loosen the check.
- If personal data is ever pushed, tell the owner at once: deleting it in a later commit does not remove it from the history.
