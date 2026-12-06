// A small in-memory stand-in for the Prisma calls the app makes, so unit tests run
// without a database. It supports only what the code uses: equality filters,
// `lt` filters, compound-unique lookups, and P2002 on unique violations.
// Phase 8 adds integration tests on a real SQLite file.
type Row = Record<string, unknown>;
type Where = Record<string, unknown>;

// { userId_platform_handle: { userId, platform, handle } } -> { userId, platform, handle }
function flatten(where: Where): Where {
  const out: Where = {};
  for (const [key, value] of Object.entries(where)) {
    const isCompound = key.includes('_') && typeof value === 'object' && value !== null && !(value instanceof Date);
    if (isCompound) Object.assign(out, value);
    else out[key] = value;
  }
  return out;
}

function matches(row: Row, where: Where): boolean {
  return Object.entries(flatten(where)).every(([key, cond]) => {
    if (cond && typeof cond === 'object' && 'lt' in cond) {
      return (row[key] as Date) < ((cond as { lt: Date }).lt);
    }
    return row[key] === cond;
  });
}

class Table {
  rows: Row[] = [];
  private seq = 0;
  reset() {
    this.rows = [];
    this.seq = 0;
  }
  constructor(
    private prefix: string,
    private uniques: string[][] = [],
    private defaults: () => Row = () => ({}),
  ) {}

  private conflicts(data: Row, ignoreId?: unknown): boolean {
    return this.uniques.some((cols) =>
      this.rows.some((r) => r.id !== ignoreId && cols.every((c) => r[c] === data[c])),
    );
  }

  async create({ data }: { data: Row }): Promise<Row> {
    if (this.conflicts(data)) {
      throw Object.assign(new Error('Unique constraint failed'), { code: 'P2002' });
    }
    const row: Row = { id: `${this.prefix}_${++this.seq}`, createdAt: new Date(), ...this.defaults(), ...data };
    this.rows.push(row);
    return row;
  }
  async findUnique({ where }: { where: Where }): Promise<Row | null> {
    return this.rows.find((r) => matches(r, where)) ?? null;
  }
  async findFirst({ where }: { where: Where }): Promise<Row | null> {
    return this.findUnique({ where });
  }
  async findMany({ where = {} }: { where?: Where } = {}): Promise<Row[]> {
    return this.rows.filter((r) => matches(r, where)); // insertion order == createdAt asc
  }
  async update({ where, data }: { where: Where; data: Row }): Promise<Row> {
    const row = this.rows.find((r) => matches(r, where));
    if (!row) throw Object.assign(new Error('Record not found'), { code: 'P2025' });
    return Object.assign(row, data);
  }
  async upsert({ where, create, update }: { where: Where; create: Row; update: Row }): Promise<Row> {
    const existing = this.rows.find((r) => matches(r, where));
    return existing ? Object.assign(existing, update) : this.create({ data: create });
  }
  async deleteMany({ where = {} }: { where?: Where } = {}): Promise<{ count: number }> {
    const before = this.rows.length;
    this.rows = this.rows.filter((r) => !matches(r, where));
    return { count: before - this.rows.length };
  }
}

export function createFakePrisma() {
  const user = new Table('user', [['email']]);
  const linkedAccount = new Table('acct', [['userId', 'platform', 'handle']], () => ({ lastSyncedAt: null }));
  const oAuthState = new Table('state', [['state']]);
  const mastodonApp = new Table('mapp', [['instanceUrl']]);

  return {
    user,
    linkedAccount,
    oAuthState,
    mastodonApp,
    // Test-only: empties every table so tests cannot leak data into each other.
    _reset: () => [user, linkedAccount, oAuthState, mastodonApp].forEach((t) => t.reset()),
    // Test-only: lets a test inspect what was really stored (e.g. that tokens are encrypted).
    _dump: () => ({
      users: user.rows,
      linkedAccounts: linkedAccount.rows,
      oAuthStates: oAuthState.rows,
      mastodonApps: mastodonApp.rows,
    }),
  };
}

export type FakePrisma = ReturnType<typeof createFakePrisma>;
