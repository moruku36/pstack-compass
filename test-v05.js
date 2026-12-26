import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const PRINTER = fileURLToPath(new URL('./bin/pstack-config', import.meta.url));
const ENTRY = fileURLToPath(new URL('./bin/pstack-compass', import.meta.url));
const CLIENTS = ['claude', 'codex'];
const posixOnly = { skip: process.platform === 'win32' ? 'POSIX file names only' : false };

function run(args, { printer = PRINTER, nodeArgs = [], input = '' } = {}) {
  const result = spawnSync(process.execPath, [...nodeArgs, printer, ...args], {
    cwd: tmpdir(),
    encoding: 'utf8',
    input,
    shell: false,
    timeout: 20_000,
  });
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  return { status: result.status, stdout: result.stdout, stderr: result.stderr };
}

const USAGE = run(['--help']).stdout;

function assertSuccess(result, stdout) {
  assert.deepEqual(result, { status: 0, stdout, stderr: '' });
}

function assertRejected(result) {
  assert.deepEqual(result, { status: 2, stdout: '', stderr: USAGE });
}

function assertClaude(result, node, entry) {
  assert.equal(result.status, 0);
  assert.equal(result.stderr, '');
  assert.match(result.stdout, /\}\n$/);
  assert.deepEqual(JSON.parse(result.stdout), {
    mcpServers: {
      'pstack-compass': { type: 'stdio', command: node, args: [entry, 'mcp'] },
    },
  });
}

function tomlString(value) {
  return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function assertCodex(result, node, entry) {
  assertSuccess(
    result,
    `[mcp_servers.pstack-compass]\ncommand = ${tomlString(node)}\nargs = [${tomlString(entry)}, "mcp"]\n`,
  );
}

// Copies only the printer into a disposable checkout with the given directory name.
function withCheckout(name, check) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pstack-v05-')));
  try {
    const repo = join(root, name);
    const bin = join(repo, 'bin');
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(repo, 'package.json'), '{"type":"module"}\n');
    writeFileSync(join(bin, 'pstack-compass'), '// placeholder: must never be started\n');
    copyFileSync(PRINTER, join(bin, 'pstack-config'));
    check({ repo, printer: join(bin, 'pstack-config'), entry: join(bin, 'pstack-compass') });
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

function overrideNodePath(value) {
  const code = `Object.defineProperty(process, 'execPath', { value: ${JSON.stringify(value)} });`;
  return ['--import', `data:text/javascript,${encodeURIComponent(code)}`];
}

test('prints the exact Claude Code configuration from an unrelated directory', () => {
  assertClaude(run(['claude']), process.execPath, ENTRY);
});

test('prints the exact Codex configuration from an unrelated directory', () => {
  assertCodex(run(['codex']), process.execPath, ENTRY);
});

test('help names every accepted form and version is independent', () => {
  assertSuccess(run(['--help']), USAGE);
  assert.match(USAGE, /\n$/);
  for (const word of ['claude', 'codex', '--help', '--version']) {
    assert.ok(USAGE.includes(word), word);
  }
  assertSuccess(run(['--version']), '0.5.0\n');
});

test('rejects every other argument list with the same generic usage', () => {
  const rejected = [
    [],
    [''],
    ['Claude'],
    ['CODEX'],
    [' claude'],
    ['codex '],
    ['claude\n'],
    ['claude', 'codex'],
    ['claude', 'claude'],
    ['claude', ''],
    ['codex', '--install'],
    ['--help', 'claude'],
    ['--version', ''],
    ['--client', 'claude'],
    ['--client=claude'],
    ['--install'],
    ['install'],
    ['mcp'],
    ['help'],
    ['-h'],
    ['-v'],
    ['--'],
    ['toString'],
    ['constructor'],
    ['__proto__'],
    ['hasOwnProperty'],
    ['private-sentinel-7f3a'],
  ];
  for (const args of rejected) assertRejected(run(args));
  assert.ok(!USAGE.includes('private-sentinel-7f3a'));
});

test('ignores standard input', () => {
  assertClaude(run(['claude'], { input: 'codex\n' }), process.execPath, ENTRY);
  assertRejected(run([], { input: 'claude\n' }));
});

const SUPPORTED_NAME = `日本 space "q" 's' #% %41 ? $x {y}`;
const BACKSLASH_NAME = `日本 space "q" 's' \\ #% %41 ? $x {y}`;

// Assumes the printer selects its client with the positional argument `claude` or `codex`.
const printConfigs = (options) => ['claude', 'codex'].map((client) => run([client], options));

const assertConfigs = ([claude, codex], entry) => {
  assertClaude(claude, process.execPath, entry);
  assertCodex(codex, process.execPath, entry);
};

const launchCheckout = ({ repo, printer, entry }) => {
  copyFileSync(ENTRY, entry);
  for (const file of ['core.js', 'mcp.js']) {
    copyFileSync(fileURLToPath(new URL(`./${file}`, import.meta.url)), join(repo, file));
  }
  const list = () => readdirSync(repo, { recursive: true }).sort();
  const before = list();
  const results = [...printConfigs({ printer }), run(['--version'], { printer: entry })];
  assert.deepEqual(list(), before);
  return results;
};

const assertLaunches = ([claude, codex, version], entry) => {
  assertConfigs([claude, codex], entry);
  assertSuccess(version, '0.4.0\n');
};

test('launches both commands from a checkout path with special characters', posixOnly, () => {
  withCheckout(SUPPORTED_NAME, (checkout) => {
    assertLaunches(launchCheckout(checkout), checkout.entry);
  });
});

test('a literal backslash in the checkout path works fully or is rejected by Node', posixOnly, () => {
  withCheckout(BACKSLASH_NAME, (checkout) => {
    const results = launchCheckout(checkout);
    if (results[2].status === 0) {
      assertLaunches(results, checkout.entry);
      return;
    }
    for (const [index, name] of ['pstack-config', 'pstack-config', 'pstack-compass'].entries()) {
      const { status, stdout, stderr } = results[index];
      assert.equal(status, 1);
      assert.equal(stdout, '');
      assert.match(stderr, /node:internal\/modules\/esm\/resolve/);
      assert.match(stderr, new RegExp(
        String.raw`TypeError \[ERR_INVALID_MODULE_SPECIFIER\]: Invalid module "[^"\n]*%5C[^"\n]*/bin/${name}" must not include encoded "/" or "\\" characters`,
      ));
    }
  });
});

test('serializes a resolved server path containing a literal backslash', posixOnly, () => {
  const entry = join('/synthetic', BACKSLASH_NAME, 'bin', 'pstack-compass');
  const preload = `
import url from 'node:url';
import { syncBuiltinESMExports } from 'node:module';
const original = url.fileURLToPath;
url.fileURLToPath = (...args) =>
  String(args[0]).endsWith('/bin/pstack-compass') ? ${JSON.stringify(entry)} : original(...args);
syncBuiltinESMExports();
`;
  const nodeArgs = ['--import', 'data:text/javascript,' + encodeURIComponent(preload)];
  assertConfigs(printConfigs({ nodeArgs }), entry);
});

test('rejects configuration for unsafe checkout paths only', posixOnly, () => {
  for (const name of ['a${b}', 'a\nb', 'a\tb', 'a\u0001b', 'a\u007fb', 'a\ufffdb']) {
    withCheckout(name, ({ printer }) => {
      for (const client of CLIENTS) assertRejected(run([client], { printer }));
      assertSuccess(run(['--help'], { printer }), USAGE);
      assertSuccess(run(['--version'], { printer }), '0.5.0\n');
    });
  }
});

test('checks and serializes the Node path independently', () => {
  const safe = `/opt/日本 "q" 's' \\ #%/node`;
  const nodeArgs = overrideNodePath(safe);
  assertClaude(run(['claude'], { nodeArgs }), safe, ENTRY);
  assertCodex(run(['codex'], { nodeArgs }), safe, ENTRY);

  for (const part of ['${HOME}', '\u0000', '\n', '\u001f', '\u007f', '\ufffd']) {
    const unsafeArgs = overrideNodePath(`/opt/${part}/node`);
    for (const client of CLIENTS) assertRejected(run([client], { nodeArgs: unsafeArgs }));
  }
});

test('a closed output pipe does not print a stack trace', posixOnly, () => {
  const result = spawnSync(
    '/bin/sh',
    ['-c', '"$1" "$2" claude | :', 'sh', process.execPath, PRINTER],
    { encoding: 'utf8', timeout: 20_000 },
  );
  assert.equal(result.error, undefined);
  assert.equal(result.signal, null);
  assert.equal(result.stderr, '');
});

test('the printer imports only the URL helper', () => {
  const source = readFileSync(PRINTER, 'utf8');
  const imports = [...source.matchAll(/^import .* from '([^']+)';$/gm)].map((match) => match[1]);
  assert.deepEqual(imports, ['node:url']);
  assert.doesNotMatch(source, /\bimport\s*\(|\brequire\s*\(|\bfetch\s*\(|process\.(?:env|stdin|getBuiltinModule)/);
});
