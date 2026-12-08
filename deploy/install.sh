#!/usr/bin/env bash
# Installs the collector pipeline as a supervised user service with health checks.
# Re-running it is safe: units are replaced and the service is restarted.
set -euo pipefail

project="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
state="${XDG_STATE_HOME:-$HOME/.local/state}/franchisedekho"

if ! command -v systemctl >/dev/null; then
  echo "systemd is not available on this host. Run 'npm run franchise:pipeline' under" >&2
  echo "whatever supervisor this host provides (supervisord, pm2, a container restart" >&2
  echo "policy), with the working directory set to $project." >&2
  exit 1
fi

mkdir -p "$units" "$state"
# The service runs outside a login shell, so the Node in use has to be named rather
# than looked up: nvm and similar installs are not on the service PATH.
node_bin="$(dirname "$(command -v node)")"
if [ ! -x "$node_bin/npm" ]; then
  echo "Could not find npm next to node ($node_bin). Install Node, or set node_bin by hand." >&2
  exit 1
fi

for unit in franchisedekho-collector.service franchisedekho-monitor.service franchisedekho-monitor.timer; do
  sed -e "s|%h/Desktop/india-franchise-directory|$project|g" -e "s|%NODE_BIN%|$node_bin|g" \
    "$project/deploy/$unit" > "$units/$unit"
done

systemctl --user daemon-reload
systemctl --user enable --now franchisedekho-collector.service
systemctl --user enable --now franchisedekho-monitor.timer

echo "Installed. The collector is running and the health check fires every 30 minutes."
echo
echo "  status:  systemctl --user status franchisedekho-collector"
echo "  logs:    journalctl --user -u franchisedekho-collector -f"
echo "           tail -f $state/collector.log"
echo "  health:  npm run franchise:monitor"
echo "  stop:    systemctl --user stop franchisedekho-collector"
echo
if ! loginctl show-user "$USER" --property=Linger 2>/dev/null | grep -q 'Linger=yes'; then
  echo "To keep the collector running when you are logged out and across reboots, run:"
  echo
  echo "    sudo loginctl enable-linger $USER"
  echo
  echo "Without it the service stops when your session ends."
fi
