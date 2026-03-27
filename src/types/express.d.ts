export {};

declare global {
  namespace Express {
    interface Request {
      rawBody?: string;
      auth?: {
        method: 'jwt' | 'apiKey';
        userId?: string;
        role?: 'user' | 'pi_device';
      };
    }
  }
}
