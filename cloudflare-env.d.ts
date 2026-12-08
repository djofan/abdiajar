declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    ADMIN_EMAIL?: string;
    AUTH_BOOTSTRAP_TOKEN_HASH?: string;
    AUTH_BOOTSTRAP_EXPIRES_AT?: string;
    AUTH_LOCAL_HTTP?: string;
    MIDTRANS_SERVER_KEY?: string;
    MIDTRANS_IS_PRODUCTION?: string;
    BUCKET?: R2Bucket;
  }
}
