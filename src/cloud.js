// 기기 사이 진행 동기화 (메인 프로세스)
//  - 로컬 save.json 이 항상 기본이고 클라우드는 그 위에 얹는다. 연결이 안 돼도 게임은 돈다.
//  - 한 번에 한 기기만 진행을 쌓는다. 쓰는 기기가 2분짜리 사용권(lease)을 잡고 30초마다 갱신한다.
//  - 양쪽이 다 바뀌었으면 사용자가 고른다.
//
// 상태(state)
//   off 설정 없음 / signedout 로그인 전 / connecting 맞추는 중 / synced 동기화됨
//   offline 연결 안 됨 / blocked 다른 기기가 쓰는 중 / prompt 사용자의 선택을 기다림

const fs = require('fs');
const path = require('path');
const { createClient } = require('@supabase/supabase-js');

const LEASE_MS = 2 * 60 * 1000;
const TICK_MS = 30 * 1000;
const FETCH_TIMEOUT = 8000;
const SESSION_TIMEOUT = 10000;
const TOLERANCE = 500;
const FRESH_CHARS = 50; // 이만큼도 안 썼으면 새 게임으로 본다

const nowIso = (plus = 0) => new Date(Date.now() + plus).toISOString();
const savedAtOf = (d) => (d && d.savedAt) || 0;

function isFresh(d) {
  const s = d && d.stats;
  return !s || ((s.totalChars || 0) < FRESH_CHARS && !s.completed);
}
function summary(d) {
  return {
    totalChars: (d && d.stats && d.stats.totalChars) || 0,
    fame: (d && d.fame) || 0,
    money: (d && d.money) || 0,
    savedAt: savedAtOf(d),
  };
}

// 로그인 세션을 파일 하나에 보관하는 저장소
function fileStorage(file) {
  const read = () => {
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) || {};
    } catch {
      return {};
    }
  };
  const write = (o) => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file + '.tmp', JSON.stringify(o));
    fs.renameSync(file + '.tmp', file);
  };
  return {
    getItem: (k) => read()[k] ?? null,
    setItem: (k, v) => write({ ...read(), [k]: v }),
    removeItem: (k) => {
      const o = read();
      delete o[k];
      write(o);
    },
    hasSession: () => Object.keys(read()).some((k) => k.endsWith('auth-token')),
  };
}

function withTimeout(promise, ms) {
  let t;
  const timer = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error('timeout')), ms);
  });
  return Promise.race([promise, timer]).finally(() => clearTimeout(t));
}

function koreanAuthError(e) {
  const m = String((e && e.message) || e || '');
  const code = (e && e.code) || '';
  if (code === 'invalid_credentials' || /invalid login credentials/i.test(m)) return '이메일이나 비밀번호가 맞지 않아요.';
  if (code === 'user_already_exists' || /already registered/i.test(m)) return '이미 가입한 이메일이에요. 로그인해 주세요.';
  if (code === 'email_not_confirmed' || /not confirmed/i.test(m)) return '메일 인증이 아직이에요. 받은 메일의 링크를 눌러 주세요.';
  if (code === 'weak_password' || /password should/i.test(m)) return '비밀번호가 너무 짧거나 쉬워요. 6자 이상으로 정해 주세요.';
  if (/email/i.test(m) && /invalid|validate/i.test(m)) return '이메일 주소를 다시 확인해 주세요.';
  if (/rate limit|too many/i.test(m)) return '시도가 너무 잦아요. 잠시 뒤에 다시 해 주세요.';
  if (/signups? not allowed|signup is disabled/i.test(m)) return '지금은 가입을 받지 않아요. Supabase 설정을 확인해 주세요.';
  if (/fetch|network|timeout|abort/i.test(m)) return '서버에 연결하지 못했어요. 인터넷을 확인해 주세요.';
  return `문제가 생겼어요: ${m}`;
}

function offlineMessage(e) {
  const m = String((e && e.message) || e || '');
  const code = (e && e.code) || '';
  if (code === '42P01' || code === 'PGRST205') return 'saves 테이블을 찾지 못했어요. Supabase에서 SQL을 실행했는지 확인해 주세요.';
  if (code === '42501') return '저장 권한이 없어요. Supabase의 테이블 정책을 확인해 주세요.';
  if (/fetch|network|timeout|abort/i.test(m) || !m) {
    return '서버에 연결하지 못했어요. 진행은 이 컴퓨터에 저장돼요. 오래 안 썼다면 Supabase 대시보드에서 프로젝트를 복구해 주세요.';
  }
  return `연결이 안 돼요. 진행은 이 컴퓨터에 저장돼요. (${m})`;
}

class Cloud {
  // opts: url, key, authFile, deviceId, deviceName
  //   getLocal()          지금 로컬 저장
  //   writeLocal(data)    받아 온 저장을 로컬에 쓰고 화면에 적용 (async 가능)
  //   flush()             화면에 쌓인 진행을 로컬에 저장하게 함 (async)
  //   getMeta(), setMeta(meta)
  //   emit(channel, payload)
  constructor(opts) {
    this.o = opts;
    this.configured = !!(opts.url && opts.key);
    this.state = this.configured ? 'connecting' : 'off';
    this.message = '';
    this.user = null;
    this.other = null;
    this.prompt = null;
    this.conflictIso = null;
    this.holding = false;
    this.lastSyncAt = 0;
    this.seq = 0; // 알림 순서가 뒤바뀌어도 화면이 최신 상태를 알 수 있게
    this.closed = false;
    this.chain = Promise.resolve();
    this.timer = null;
    if (!this.configured) return;
    this.storage = fileStorage(opts.authFile);
    this.client = createClient(opts.url, opts.key, {
      auth: { storage: this.storage, persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
      global: {
        fetch: (input, init = {}) => {
          const limit = AbortSignal.timeout(FETCH_TIMEOUT);
          return fetch(input, { ...init, signal: init.signal ? AbortSignal.any([init.signal, limit]) : limit });
        },
      },
    });
  }

  // ---------- 상태 ----------
  // 이 동안에는 진행도 로컬 저장도 하지 않는다
  get frozen() {
    return this.state === 'blocked' || this.state === 'prompt';
  }
  status() {
    return {
      seq: this.seq,
      state: this.state,
      configured: this.configured,
      email: this.user ? this.user.email : null,
      deviceName: this.o.deviceName,
      other: this.other,
      message: this.message,
      lastSyncAt: this.lastSyncAt,
      prompt: this.prompt,
    };
  }
  _set(state, message = '') {
    this.state = state;
    this.message = message;
    this.seq++;
    if (state !== 'prompt') this.prompt = null;
    if (!this.closed) this.o.emit('cloud-status', this.status());
  }
  _ask(prompt) {
    this.prompt = prompt;
    this._set('prompt');
    this.o.emit('cloud-prompt', prompt);
  }
  _meta(patch) {
    this.o.setMeta({ ...(this.o.getMeta() || {}), ...patch });
  }
  _synced(iso, savedAt) {
    const patch = { userId: this.user.id, lastRemoteIso: iso, lastRemoteAt: Date.parse(iso), pendingIso: null, pendingSavedAt: 0 };
    if (savedAt !== undefined) patch.lastLocalSavedAt = savedAt;
    this._meta(patch);
    this.lastSyncAt = Date.now();
    this.other = null;
    this._set('synced');
  }
  // 요청이 겹치지 않게 한 줄로 세운다
  _run(fn) {
    const p = this.chain.then(fn);
    this.chain = p.catch(() => {});
    return p;
  }

  // ---------- 시작, 로그인 ----------
  start() {
    if (!this.configured) return Promise.resolve();
    if (this.o.autoTick !== false) this.timer = setInterval(() => this.tick(), TICK_MS);
    return this._run(() => this._begin());
  }
  async _begin(opt) {
    if (this.closed) return;
    let session = null;
    try {
      const { data } = await withTimeout(this.client.auth.getSession(), SESSION_TIMEOUT);
      session = data && data.session;
    } catch {}
    if (!session) {
      // 로그인한 적이 있는데 지금 확인을 못 하는 것이면 연결 문제로 본다
      if (this.storage.hasSession()) this._set('offline', offlineMessage(new Error('network')));
      else {
        this.user = null;
        this._set('signedout');
      }
      return;
    }
    this.user = { id: session.user.id, email: session.user.email };
    await this._connect(opt);
  }

  signIn(email, password) {
    return this._auth(() => this.client.auth.signInWithPassword({ email, password }));
  }
  signUp(email, password) {
    return this._auth(() => this.client.auth.signUp({ email, password }));
  }
  _auth(call) {
    if (!this.configured) return Promise.resolve({ ok: false, message: '클라우드 설정이 아직 없어요.' });
    return this._run(async () => {
      try {
        const { data, error } = await call();
        if (error) return { ok: false, message: koreanAuthError(error) };
        if (!data.session) return { ok: false, message: '가입 확인 메일을 보냈어요. 메일의 링크를 누른 뒤 로그인해 주세요.' };
        this.user = { id: data.session.user.id, email: data.session.user.email };
      } catch (e) {
        return { ok: false, message: koreanAuthError(e) };
      }
      await this._connect();
      return { ok: true };
    });
  }
  signOut() {
    if (!this.configured) return Promise.resolve();
    return this._run(async () => {
      if (!this.frozen) await this.o.flush();
      await this._release();
      try {
        await this.client.auth.signOut({ scope: 'local' });
      } catch {}
      this.user = null;
      this.other = null;
      this._set('signedout');
    });
  }

  // ---------- 서버 요청 ----------
  async _fetchRow() {
    const { data, error } = await this.client
      .from('saves')
      .select('data,device_id,device_name,lease_until,updated_at')
      .eq('user_id', this.user.id)
      .maybeSingle();
    if (error) throw error;
    return data;
  }
  _lease(ms = LEASE_MS) {
    return { device_id: this.o.deviceId, device_name: this.o.deviceName, lease_until: nowIso(ms) };
  }
  // 조건에 맞을 때만 고친다. 고친 행의 updated_at, 없으면 null
  async _update(patch, iso, force) {
    let q = this.client.from('saves').update(patch).eq('user_id', this.user.id).eq('updated_at', iso);
    if (!force) q = q.or(`device_id.eq."${this.o.deviceId}",lease_until.lt."${nowIso()}"`);
    const { data, error } = await q.select('updated_at');
    if (error) throw error;
    return data && data.length ? data[0].updated_at : null;
  }
  // 로컬 저장을 올린다. 성공하면 true
  async _push(iso, local, leaseMs) {
    const patch = { ...this._lease(leaseMs), data: local, updated_at: nowIso() };
    // 올라갔는데 응답만 못 받은 경우를 알아보려고 적어 둔다
    this._meta({ pendingIso: patch.updated_at, pendingSavedAt: savedAtOf(local) });
    const got = await this._update(patch, iso);
    if (!got) return false;
    this._synced(got, savedAtOf(local));
    return true;
  }
  _othersLease(row) {
    return row.device_id !== this.o.deviceId && row.lease_until && Date.parse(row.lease_until) > Date.now();
  }
  _fail(e) {
    this.holding = false;
    this._set('offline', offlineMessage(e));
  }

  // ---------- 연결 ----------
  async _connect({ force = false, lost = false } = {}) {
    this.holding = false;
    this.conflictIso = null;
    const wasFrozen = this.frozen;
    this._set('connecting');
    try {
      if (!wasFrozen) await this.o.flush();
      for (let i = 0; i < 4; i++) {
        if (this.closed) return;
        if (await this._connectOnce(force, lost)) return;
      }
      throw new Error('다른 기기의 저장과 자꾸 겹쳐요');
    } catch (e) {
      this._fail(e);
    }
  }
  // 그사이 원격이 바뀌어 다시 해야 하면 false
  async _connectOnce(force, lost) {
    const local = this.o.getLocal();
    const row = await this._fetchRow();
    if (!row) {
      const updated_at = nowIso();
      const { data, error } = await this.client
        .from('saves')
        .insert({ user_id: this.user.id, data: local || {}, updated_at, ...this._lease() })
        .select('updated_at');
      if (error) {
        if (error.code === '23505') return false; // 다른 기기가 막 만들었다
        throw error;
      }
      this.holding = true;
      this._synced(data[0].updated_at, savedAtOf(local));
      return true;
    }
    if (!force && this._othersLease(row)) {
      this.other = row.device_name || '다른 기기';
      this._ask({ kind: lost ? 'lost' : 'takeover', device: this.other });
      return true;
    }
    if (!(await this._update(this._lease(), row.updated_at, force))) return false;
    this.holding = true;

    const meta = this.o.getMeta() || {};
    const remoteAt = Date.parse(row.updated_at);
    const sameUser = meta.userId === this.user.id;
    // 지난번에 내가 올렸는데 응답만 못 받은 저장이면 내 것으로 친다
    const mine = sameUser && meta.pendingIso && Date.parse(meta.pendingIso) === remoteAt && row.device_id === this.o.deviceId;
    if (mine) this._meta({ lastRemoteIso: row.updated_at, lastRemoteAt: remoteAt, lastLocalSavedAt: meta.pendingSavedAt, pendingIso: null });
    const base = mine ? this.o.getMeta() : meta;

    // 기기마다 시계가 조금 달라서 늦은 쪽뿐 아니라 이른 쪽도 바뀐 것으로 본다
    const remoteChanged = !sameUser || Math.abs(remoteAt - (base.lastRemoteAt || 0)) > TOLERANCE;
    // 저장 시각은 저장할 때만 바뀌므로 같은지만 본다 (크기로 보면 시계가 느린 기기의 진행을 놓친다)
    const localChanged = sameUser ? savedAtOf(local) !== (base.lastLocalSavedAt || 0) : !isFresh(local);
    // 로컬 저장이 사라져 새 게임이 된 경우, 클라우드 진행을 말없이 덮지 않는다
    const wiped = localChanged && isFresh(local) && !isFresh(row.data);

    if (localChanged && (remoteChanged || wiped)) {
      this.conflictIso = row.updated_at;
      this._ask({ kind: 'conflict', local: summary(local), remote: { ...summary(row.data), savedAt: savedAtOf(row.data) || remoteAt } });
      return true;
    }
    if (remoteChanged) {
      await this._pull(row);
      return true;
    }
    if (localChanged) return this._push(row.updated_at, local);
    this._synced(row.updated_at);
    return true;
  }
  async _pull(row) {
    await this.o.writeLocal(row.data);
    this._synced(row.updated_at, savedAtOf(row.data));
  }

  // ---------- 사용자의 선택 ----------
  choice(kind) {
    if (!this.configured) return Promise.resolve();
    return this._run(async () => {
      if (!this.user || !this.frozen) return;
      const conflict = this.prompt && this.prompt.kind === 'conflict';
      if (kind === 'take' && !conflict) return this._connect({ force: true });
      if (kind === 'later' && !conflict) return this._set('blocked');
      if (!conflict || !(kind === 'local' || kind === 'remote')) return;
      const iso = this.conflictIso;
      try {
        if (kind === 'local') {
          if (await this._push(iso, this.o.getLocal())) return;
        } else {
          const row = await this._fetchRow();
          if (row && row.updated_at === iso && (await this._update(this._lease(), iso))) return await this._pull(row);
        }
      } catch (e) {
        // 고르지 못한 채 연결이 끊겼다. 기준점은 그대로라서 다음에 다시 물어본다
        return this._fail(e);
      }
      await this._connect({ lost: true });
    });
  }

  // ---------- 주기 저장 ----------
  tick() {
    if (!this.configured || this.closed) return Promise.resolve();
    return this._run(() => this._tick());
  }
  async _tick() {
    if (this.closed || this.state === 'signedout') return;
    if (!this.user || this.state === 'offline' || this.state === 'connecting') return this._begin();
    try {
      if (this.state === 'blocked') {
        // 다른 기기가 놓았으면 이어받는다
        const row = await this._fetchRow();
        if (!row || !this._othersLease(row)) await this._connect();
        else this.other = row.device_name || '다른 기기';
        return;
      }
      if (this.state === 'prompt') {
        // 고르는 동안 사용권만 유지한다
        if (this.conflictIso && !(await this._update(this._lease(), this.conflictIso))) await this._connect({ lost: true });
        return;
      }
      const meta = this.o.getMeta();
      const local = this.o.getLocal();
      if (savedAtOf(local) !== (meta.lastLocalSavedAt || 0)) {
        if (await this._push(meta.lastRemoteIso, local)) return;
      } else {
        const got = await this._update(this._lease(), meta.lastRemoteIso);
        if (got) return this._synced(got);
      }
      // 다른 기기가 가져갔거나 그사이 저장했다
      await this._connect({ lost: true });
    } catch (e) {
      // 고르는 중이었다면 물음을 그대로 둔다
      if (this.state !== 'prompt' && this.state !== 'blocked') this._fail(e);
    }
  }
  async syncNow() {
    if (!this.configured || !this.user) return;
    if (this.state === 'synced') await this.o.flush();
    return this.tick();
  }

  // ---------- 끌 때 ----------
  // 사용권을 쥐고 있으면 바뀐 진행과 함께 반납한다
  async _release() {
    if (!this.holding || !this.user) return;
    this.holding = false;
    try {
      const patch = { lease_until: nowIso() };
      if (this.state === 'prompt') {
        if (this.conflictIso) await this._update(patch, this.conflictIso);
        return;
      }
      const meta = this.o.getMeta() || {};
      const local = this.o.getLocal();
      if (savedAtOf(local) !== (meta.lastLocalSavedAt || 0)) await this._push(meta.lastRemoteIso, local, 0);
      else await this._update(patch, meta.lastRemoteIso);
    } catch {}
  }
  close() {
    clearInterval(this.timer);
    if (!this.configured) return Promise.resolve();
    return this._run(async () => {
      await this._release();
      this.closed = true;
    });
  }
}

module.exports = { Cloud };
