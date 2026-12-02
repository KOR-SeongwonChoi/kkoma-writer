// 가짜 Supabase 로 두 기기 동기화 시나리오를 확인한다. 실패하면 exit 1
const Module = require('module');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

// ---------- 가짜 시계 ----------
let clock = Date.parse('2026-12-01T00:00:00.000Z');
Date.now = () => clock;
const SEC = 1000;
const MINUTE = 60 * SEC;

// ---------- 가짜 DB ----------
let row = null;
let nextClient = null; // { online, loseResponse }

class Query {
  constructor(net) {
    this.net = net;
    this.conds = [];
    this.kind = 'select';
  }
  select() { return this; }
  insert(v) { this.kind = 'insert'; this.v = v; return this; }
  update(v) { this.kind = 'update'; this.v = v; return this; }
  maybeSingle() { this.single = true; return this; }
  eq(k, v) {
    this.conds.push((r) => (k === 'updated_at' ? Date.parse(r[k]) === Date.parse(v) : r[k] === v));
    return this;
  }
  or(s) {
    const m = /^device_id\.eq\."([^"]+)",lease_until\.lt\."([^"]+)"$/.exec(s);
    assert(m, 'or 필터 형식: ' + s);
    this.conds.push((r) => r.device_id === m[1] || Date.parse(r.lease_until) < Date.parse(m[2]));
    return this;
  }
  then(ok, bad) { return Promise.resolve().then(() => this.exec()).then(ok, bad); }
  exec() {
    if (!this.net.online) return { data: null, error: { message: 'TypeError: fetch failed' } };
    const copy = (x) => JSON.parse(JSON.stringify(x));
    const hit = row && this.conds.every((c) => c(row));
    if (this.kind === 'select') return { data: hit ? copy(row) : null, error: null };
    if (this.kind === 'insert') {
      if (row) return { data: null, error: { code: '23505', message: 'duplicate' } };
      row = copy(this.v);
      return { data: [copy(row)], error: null };
    }
    if (!hit) return { data: [], error: null };
    row = { ...row, ...copy(this.v) };
    if (this.net.loseResponse) {
      this.net.loseResponse = false;
      return { data: null, error: { message: 'TypeError: fetch failed' } };
    }
    return { data: [copy(row)], error: null };
  }
}
const load = Module._load;
Module._load = function (name, ...rest) {
  if (name !== '@supabase/supabase-js') return load.call(this, name, ...rest);
  return {
    createClient(_url, _key, opts) {
      const net = nextClient;
      const user = { id: 'u1', email: 'a@example.com' };
      const session = { user };
      let on = net.signedIn;
      if (on) opts.auth.storage.setItem('sb', 'x');
      return {
        auth: {
          getSession: async () => ({ data: { session: on ? session : null } }),
          signInWithPassword: async () => {
            on = true;
            return { data: { session }, error: null };
          },
          signOut: async () => { on = false; },
        },
        from: () => new Query(net),
      };
    },
  };
};
const { Cloud } = require('../src/cloud');

// ---------- 가짜 기기 ----------
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kkoma-test-'));
const game = (chars) => ({ stats: { totalChars: chars, completed: 0 }, fame: 0, money: 0, savedAt: clock });

class Device {
  constructor(id, local) {
    this.id = id;
    this.local = local;
    this.meta = null;
    this.signedIn = false;
  }
  boot() {
    this.net = nextClient = { online: true, signedIn: this.signedIn };
    this.prompts = [];
    this.pulled = 0;
    this.cloud = new Cloud({
      url: 'x', key: 'y', autoTick: false,
      authFile: path.join(tmp, this.id + '.json'),
      deviceId: this.id, deviceName: 'PC-' + this.id,
      getLocal: () => JSON.parse(JSON.stringify(this.local)),
      writeLocal: (d) => { this.local = JSON.parse(JSON.stringify(d)); this.pulled++; },
      flush: async () => {},
      getMeta: () => this.meta,
      setMeta: (m) => { this.meta = m; },
      emit: (ch, p) => { if (ch === 'cloud-prompt') this.prompts.push(p); },
    });
    return this.cloud.start();
  }
  async login() {
    const r = await this.cloud.signIn('a@example.com', 'x');
    this.signedIn = true;
    return r;
  }
  type(n) {
    if (this.cloud && this.cloud.frozen) return;
    this.local = { ...this.local, stats: { ...this.local.stats, totalChars: this.local.stats.totalChars + n }, savedAt: clock };
  }
  get chars() { return this.local.stats.totalChars; }
  get state() { return this.cloud.state; }
  get lastPrompt() { return this.prompts[this.prompts.length - 1]; }
}
const pass = (ms) => { clock += ms; };
const remoteChars = () => row.data.stats.totalChars;
async function step(name, fn) {
  await fn();
  console.log('통과', name);
}

(async () => {
  const A = new Device('A', game(1000));
  const B = new Device('B', game(0));

  await step('1. 첫 로그인 업로드', async () => {
    await A.boot();
    assert.equal(A.state, 'signedout');
    assert((await A.login()).ok);
    assert.equal(A.state, 'synced');
    assert.equal(remoteChars(), 1000);
    assert.equal(row.device_id, 'A');
  });
  await step('2. 진행 push', async () => {
    pass(30 * SEC);
    A.type(100);
    await A.cloud.tick();
    assert.equal(remoteChars(), 1100);
  });
  await step('3. A 사용 중일 때 B는 blocked', async () => {
    pass(10 * SEC);
    await B.boot();
    await B.login();
    assert.equal(B.lastPrompt.kind, 'takeover');
    assert.equal(B.lastPrompt.device, 'PC-A');
    await B.cloud.choice('later');
    assert.equal(B.state, 'blocked');
    await B.cloud.tick();
    assert.equal(B.state, 'blocked');
    assert.equal(row.device_id, 'A');
  });
  await step('4. B 이어 하기 -> A 진행 받아 옴', async () => {
    await B.cloud.choice('take');
    assert.equal(B.state, 'synced');
    assert.equal(B.chars, 1100);
    assert.equal(row.device_id, 'B');
  });
  await step('5. A가 넘어간 것 감지, 덮어쓰지 않음', async () => {
    pass(10 * SEC);
    A.type(7);
    B.type(50);
    await B.cloud.tick();
    await A.cloud.tick();
    assert.equal(A.lastPrompt.kind, 'lost');
    assert(A.cloud.frozen);
    assert.equal(remoteChars(), 1150);
    await A.cloud.choice('later');
  });
  await step('6. B 종료 시 저장하고 반납', async () => {
    pass(10 * SEC);
    B.type(25);
    await B.cloud.close();
    assert.equal(remoteChars(), 1175);
    assert(Date.parse(row.lease_until) <= clock);
  });
  await step('7. A 재연결 시 충돌 질문, 클라우드 선택', async () => {
    pass(5 * SEC);
    await A.cloud.tick();
    assert.equal(A.lastPrompt.kind, 'conflict');
    assert.equal(A.lastPrompt.local.totalChars, 1107);
    assert.equal(A.lastPrompt.remote.totalChars, 1175);
    assert.equal(remoteChars(), 1175);
    await A.cloud.choice('remote');
    assert.equal(A.state, 'synced');
    assert.equal(A.chars, 1175);
  });
  await step('8. 오프라인 중 진행 -> 복구 후 push', async () => {
    A.net.online = false;
    pass(30 * SEC);
    A.type(40);
    await A.cloud.tick();
    assert.equal(A.state, 'offline');
    assert.equal(remoteChars(), 1175);
    A.net.online = true;
    pass(30 * SEC);
    await A.cloud.tick();
    assert.equal(A.state, 'synced');
    assert.equal(remoteChars(), 1215);
  });
  await step('9. 사용권 만료 뒤 B가 받아 옴, 오래된 A는 덮어쓰지 않고 충돌 질문', async () => {
    pass(5 * MINUTE);
    await B.boot();
    assert.equal(B.state, 'synced');
    assert.equal(B.chars, 1215);
    B.type(300);
    pass(30 * SEC);
    await B.cloud.tick();
    await B.cloud.close();
    pass(5 * MINUTE);
    A.type(9);
    await A.cloud.tick();
    assert.equal(A.lastPrompt.kind, 'conflict');
    assert.equal(remoteChars(), 1515);
  });

  // ---------- 추가로 확인하는 경우 ----------
  await step('10. 충돌을 고르지 않고 껐다 켜도 다시 물어봄', async () => {
    await A.cloud.close();
    pass(10 * SEC);
    await A.boot();
    assert.equal(A.lastPrompt.kind, 'conflict');
    assert.equal(remoteChars(), 1515);
    await A.cloud.choice('local');
    assert.equal(A.state, 'synced');
    assert.equal(remoteChars(), 1224);
  });
  await step('11. 올라갔는데 응답만 잃으면 충돌로 보지 않음', async () => {
    pass(30 * SEC);
    A.type(10);
    A.net.loseResponse = true;
    await A.cloud.tick();
    assert.equal(A.state, 'offline');
    assert.equal(remoteChars(), 1234);
    const n = A.prompts.length;
    pass(30 * SEC);
    A.type(1);
    await A.cloud.tick();
    assert.equal(A.state, 'synced');
    assert.equal(A.prompts.length, n);
    assert.equal(remoteChars(), 1235);
  });
  await step('12. 로컬 저장이 사라져 새 게임이면 말없이 덮지 않음', async () => {
    await A.cloud.close();
    pass(MINUTE);
    A.local = game(0);
    await A.boot();
    assert.equal(A.lastPrompt.kind, 'conflict');
    assert.equal(remoteChars(), 1235);
    await A.cloud.choice('remote');
    assert.equal(A.chars, 1235);
  });
  await step('13. 시계가 느린 기기가 올린 저장도 바뀐 것으로 봄', async () => {
    await A.cloud.close();
    const real = clock;
    clock -= 90 * SEC; // B 의 시계가 90초 느리다
    row.lease_until = new Date(clock - 1).toISOString();
    await B.boot();
    assert.equal(B.chars, 1235);
    B.type(500);
    clock += SEC;
    await B.cloud.close();
    clock = real + 10 * SEC;
    await A.boot();
    assert.equal(A.state, 'synced');
    assert.equal(A.chars, 1735);
  });

  await step('14. 로그아웃하면 사용권을 반납하고 더 올리지 않음', async () => {
    await A.cloud.signOut();
    assert.equal(A.state, 'signedout');
    assert(Date.parse(row.lease_until) <= clock);
    pass(MINUTE);
    A.type(5);
    await A.cloud.tick();
    assert.equal(remoteChars(), 1735);
  });

  fs.rmSync(tmp, { recursive: true, force: true });
  console.log('모두 통과');
})().catch((e) => {
  console.error('실패', e);
  process.exit(1);
});
