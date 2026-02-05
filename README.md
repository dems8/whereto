# Whereto

Multi-service local booking platform. Book haircuts, car repairs, home services - all in one place.

## Project Structure

Turborepo monorepo with:
- `apps/web` - React PWA frontend
- `apps/api` - NestJS backend
- `packages/` - Shared packages

## Quick Start

```bash
# 1. Install dependencies
npm install

# 2. Set up environment variables
cp .env.example .env
cp apps/api/.env.example apps/api/.env
cp apps/web/.env.example apps/web/.env

# 3. Start local database (requires Docker)
docker-compose up -d

# 4. Generate Prisma client
cd apps/api
npx prisma generate
cd ../..

# 5. Run migrations
cd apps/api
npx prisma migrate dev --name init
cd ../..

# 6. Seed database (optional)
cd apps/api
npm run db:seed
cd ../..

# 7. Start development servers
npm run dev
```

Frontend will be available at `http://localhost:5173`
Backend will be available at `http://localhost:3001`

## Tech Stack

- **Frontend**: React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, Zustand
- **Backend**: NestJS, Prisma, PostgreSQL, Redis, Stripe
- **Deployment**: Vercel (frontend), Railway/Render (backend)

## Documentation

- [Research & Market Analysis](../Whereto/) - Market research and strategy
- [Technical Specs](../Whereto/specs/) - Implementation specs by domain
- [Project Setup Guide](../Whereto/specs/00-PROJECT-SETUP.md) - Detailed setup instructions

## Development

```bash
# Run tests
npm run test

# Lint
npm run lint

# Type check
npm run typecheck

# Build for production
npm run build
```

## License

MIT
