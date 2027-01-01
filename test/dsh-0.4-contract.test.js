import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

import semver from 'semver';
import { parse } from 'yaml';

import { SETTINGS_ENTRY } from '../lib/index.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

/** 与宿主 `dsh-app-boot` 的 `unmetRequirements()` 同口径（含预发布版本）。 */
const satisfiesDsh = (version, range) => semver.satisfies(version, range, { includePrerelease: true });

const PEER_RANGES = [pkg.engines.dsh, pkg.peerDependencies['@deepseek-ai/dsh-llm'], pkg.peerDependencies['@deepseek-ai/dsh-session']];

test('DSH 0.4.0 契约：engines.dsh 与 dsh-llm / dsh-session peer 范围同步放行 0.4.0 全预发布线', () => {
	assert.equal(typeof pkg.engines.dsh, 'string');
	const accepted = [
		'0.2.2-rc.5',
		'0.3.0-rc.2',
		'0.3.0-rc.5',
		'0.4.0-alpha.1',
		'0.4.0-alpha.2',
		'0.4.0-alpha.3',
		'0.4.0-rc.1',
		'0.4.0-rc.2',
		'0.4.0',
	];
	const rejected = ['0.2.0-rc.2', '0.5.0-alpha.1', '0.5.0-rc.1', '0.5.0'];
	for (const range of PEER_RANGES) {
		for (const version of accepted) {
			assert.equal(satisfiesDsh(version, range), true, `${range} 必须接受 ${version}`);
		}
		for (const version of rejected) {
			assert.equal(satisfiesDsh(version, range), false, `${range} 必须拒绝 ${version}`);
		}
	}
});

test('DSH 0.4.0 契约：旧 <0.4.0-0 上界确实会拒绝 0.4.0-rc.1 / rc.2（防假绿回归）', () => {
	const oldRange = '>=0.2.1-0 <0.4.0-0';
	for (const version of ['0.4.0-rc.1', '0.4.0-rc.2']) {
		assert.equal(satisfiesDsh(version, oldRange), false, `${oldRange} 在旧宿主门禁下必须拒绝 ${version}`);
		assert.equal(satisfiesDsh(version, pkg.engines.dsh), true, `放宽后的 engines.dsh 必须放行 ${version}`);
	}
});

test('bundle 挂载契约：cordis.patch.yml 用 insert 挂载 llm-fallback，与 SETTINGS_ENTRY 一致', () => {
	// 宿主 bundle 机制靠 `- insert` 把 llm-fallback 放进组合树；消费者的 profile
	// cordis.patch.yml 只负责按 id 覆盖它。entry id 一旦漂移，消费者覆盖会报
	// `patch: entry "llm-fallback" not found` 并静默丢失整行配置。
	const patch = parse(readFileSync(join(root, 'cordis.patch.yml'), 'utf8'));
	assert.ok(Array.isArray(patch), 'cordis.patch.yml 顶层必须是补丁数组');
	const inserted = patch.flatMap((layer) => (Array.isArray(layer?.insert) ? layer.insert : []));
	const entry = inserted.find((row) => row.id === SETTINGS_ENTRY);
	assert.ok(entry, `cordis.patch.yml 必须 insert id 为 ${SETTINGS_ENTRY} 的行`);
	assert.equal(SETTINGS_ENTRY, 'llm-fallback');
	assert.equal(entry.name, pkg.name);
});
