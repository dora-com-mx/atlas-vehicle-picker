# Packed-consumer verification locks

Each directory pins a verification host, not the SDK runtime: plain, React 18.3.1 or React 19.3.0. `scripts/verify.py` copies the example into a fresh directory, checks its verification manifest against the lock and installs with `npm ci`. Only the integrity of `file:picker.tgz` is rebound to the freshly compared pack; registry package versions, URLs and integrity values stay frozen. An SDK version or dependency metadata change requires lock review. Never regenerate locks as part of the gate.

Run `python -O scripts/verify.py --browser` with an available Chromium executable (`BROWSER_EXECUTABLE`) and its system libraries. `npm_config_offline=true` additionally tests a prepopulated npm cache without registry access. Omitting `--browser` runs only the non-browser gates.
