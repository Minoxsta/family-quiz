// Finds the address a phone on the home network can use to reach the server.
// On WSL2 that is the Windows address and the port Windows forwards.

import { execFile } from 'node:child_process';
import { networkInterfaces, release } from 'node:os';
import { promisify } from 'node:util';

const LOOKUP_TIMEOUT_MS = 30_000;
const VIRTUAL_INTERFACE = /^(docker|br-|veth|virbr|vmnet|utun|tun|tap|tailscale|wg)/;
const WINDOWS_ADDRESSES = `Get-NetIPConfiguration |
  Where-Object { $_.IPv4DefaultGateway -and $_.NetAdapter.Status -eq 'Up' -and $_.NetAdapter.HardwareInterface } |
  ForEach-Object { $_.IPv4Address.IPAddress }`;

export const isWsl = () => /microsoft/i.test(release());

// Accepts "host:port" or a full http(s) address. Returns null if it is unusable.
export function parseAddress(text) {
  const withScheme = /^https?:\/\//i.test(text) ? text : `http://${text}`;
  if (!URL.canParse(withScheme)) return null;
  const url = new URL(withScheme);
  // The QR code has room for short addresses only.
  return url.origin.length <= 70 ? url.origin : null;
}

export function localAddresses(interfaces = networkInterfaces()) {
  return Object.entries(interfaces)
    .filter(([name]) => !VIRTUAL_INTERFACE.test(name))
    .flatMap(([, addresses]) => addresses)
    .filter((a) => a.family === 'IPv4' && !a.internal)
    .map((a) => a.address);
}

// `portProxy` is the output of netsh. Its headings are in the Windows language,
// so only the rows are read: listen address and port, then target address and port.
export function windowsAddress({ windowsIps, portProxy, wslIps, port }) {
  const [windowsIp] = windowsIps;
  if (!windowsIp) return null;
  for (const line of portProxy.split(/\r?\n/)) {
    const row = line.trim().match(/^(\S+)\s+(\d+)\s+(\S+)\s+(\d+)$/);
    if (!row) continue;
    const [, listenIp, listenPort, targetIp, targetPort] = row;
    const reachesServer = ['127.0.0.1', 'localhost', ...wslIps].includes(targetIp);
    if (Number(targetPort) !== port || !reachesServer) continue;
    if (['0.0.0.0', '*'].includes(listenIp)) return `http://${windowsIp}:${listenPort}`;
    if (windowsIps.includes(listenIp)) return `http://${listenIp}:${listenPort}`;
  }
  // With mirrored networking, WSL shares the Windows address and needs no forwarding.
  const shared = windowsIps.find((ip) => wslIps.includes(ip));
  return shared ? `http://${shared}:${port}` : null;
}

const execFileAsync = promisify(execFile);
const runWindows = async (command, args) =>
  (await execFileAsync(command, args, { timeout: LOOKUP_TIMEOUT_MS })).stdout;

// Returns an address such as http://192.0.2.10:3001, or null if none was found.
export async function findPhoneAddress({ port, wsl = isWsl(), localIps = localAddresses(), run = runWindows }) {
  if (!wsl) return localIps[0] ? `http://${localIps[0]}:${port}` : null;
  try {
    const [ips, portProxy] = await Promise.all([
      run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', WINDOWS_ADDRESSES]),
      run('netsh.exe', ['interface', 'portproxy', 'show', 'v4tov4']),
    ]);
    const windowsIps = ips.split(/\s+/).filter(Boolean);
    return windowsAddress({ windowsIps, portProxy, wslIps: localIps, port });
  } catch {
    return null; // Windows programs can be turned off in WSL.
  }
}
