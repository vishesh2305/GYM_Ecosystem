import type { DbHandle } from "@gym/db";
import { featureFlags } from "@gym/db/schema";
import { isFlagOn, type FlagRule, type FlagSubject } from "@gym/domain";
import { Inject, Injectable, Logger } from "@nestjs/common";
import type { Redis } from "ioredis";
import type { ApiEnv } from "../env";
import { DB, ENV, REDIS } from "../tokens";

const CACHE_SECONDS = 30;

/** Feature flags from Postgres, cached in Redis for 30 s. Unknown flags are off. */
@Injectable()
export class FeatureFlags {
  private readonly logger = new Logger(FeatureFlags.name);
  /** Per QUEUE_PREFIX, like the queues: deployments (and test files) sharing one Redis keep their own cache. */
  private readonly cacheKey: string;

  constructor(
    @Inject(DB) private readonly db: DbHandle,
    @Inject(REDIS) private readonly redis: Redis,
    @Inject(ENV) env: ApiEnv,
  ) {
    this.cacheKey = `ff:v1:${env.QUEUE_PREFIX}:all`;
  }

  async isEnabled(key: string, subject: FlagSubject = {}): Promise<boolean> {
    const flag = (await this.load()).find((f) => f.key === key);
    return flag ? isFlagOn(flag, subject) : false;
  }

  /** Call after changing flags so every instance sees the change at once. */
  async invalidate(): Promise<void> {
    await this.redis.del(this.cacheKey);
  }

  private async load(): Promise<FlagRule[]> {
    const cached = await this.redis.get(this.cacheKey).catch((error: Error) => {
      this.logger.warn(`flag cache read failed: ${error.message}`);
      return null;
    });
    if (cached) return JSON.parse(cached) as FlagRule[];

    const rules: FlagRule[] = (await this.db.db.select().from(featureFlags)).map((f) => ({
      key: f.key,
      enabled: f.enabled,
      rolloutPercent: f.rolloutPercent,
      tenantIds: f.tenantIds,
      userIds: f.userIds,
    }));
    await this.redis
      .set(this.cacheKey, JSON.stringify(rules), "EX", CACHE_SECONDS)
      .catch((error: Error) => {
        this.logger.warn(`flag cache write failed: ${error.message}`);
      });
    return rules;
  }
}
