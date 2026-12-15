# ECHO — Community Issues Platform

**Every community has a voice.**

ECHO is a community-focused platform for reporting, discovering, and following public infrastructure and environmental issues. It brings community reports together on an interactive map and provides AI-assisted analysis to help people understand reported issues.

**Live application:** https://echo-weld-gamma.vercel.app/  
**Source code:** https://github.com/mkntech-bot/ECHO-Community-Issues-platform

---

## The problem

Public problems such as damaged roads, flooding, poor sanitation, broken streetlights, and power outages can be difficult for communities to report and track. Information may be scattered, and residents may not know whether an issue has already been reported or what its current status is.

ECHO is designed to give communities a shared place to make these issues visible, contribute information, and follow their progress.

## The solution

ECHO combines community-driven reporting, geographical visualization, participation tools, administrative oversight, and an AI-assisted community intelligence agent.

Its long-term goal is to make public issues easier to discover and understand, while helping communities and responsible local stakeholders make better-informed decisions.

## Key capabilities

### Interactive community map
- Explore public community reports by location.
- Search and filter reported issues.
- Distinguish unresolved and resolved reports on the map.
- Open reports to review their details and community activity.

### Public issue reporting
ECHO is focused on public and community issues, including:

- Roads and bridges
- Drainage and flooding
- Streetlights and public lighting
- Water and sanitation
- Waste and environmental hazards
- Public facilities and safety
- Power outages and electricity

Reports can include descriptions, locations, and supporting images where enabled.

### Community participation
Eligible, email-verified members can participate in supported actions such as confirming reports and contributing to discussions. Report owners can manage their own reports through the supported controls.

### Authentication and role-based access
The platform supports Google sign-in and email/password authentication, with email verification and role-based permissions.

The intended role structure includes:
- **Verified citizens** — participate in community reporting.
- **Verified community leaders** — access permitted information for their assigned areas.
- **Country administrators** — carry out administrative responsibilities within their country.
- **Global administrators** — oversee platform-wide administration.

Access is restricted according to account status, role, and geographical scope.

### In-app notifications
An in-app notification experience helps users keep up with relevant platform activity.

### ECHO Community Intelligence Agent
ECHO includes a server-side AI assistant powered by Google's Gemini API. It is designed to help users understand community issue information and support permitted analysis workflows.

AI-assisted administrative outputs are treated as drafts and require human approval; the agent is not designed to independently change issue statuses, user permissions, suspensions, or leader verification decisions.

---

## Technology

| Technology | Role |
|---|---|
| React 19 | User interface |
| TypeScript | Application logic and type safety |
| Vite | Development server and frontend build |
| Tailwind CSS 4 | Styling |
| Firebase Authentication | User authentication |
| Cloud Firestore | Application data and security rules |
| Google Gemini API | AI-assisted analysis |
| Leaflet and MapLibre GL | Mapping and geographical visualization |
| Express and esbuild | Server API and API bundling |
| Vercel | Deployment |

## Security and privacy

Security and privacy are important design considerations in ECHO. The repository includes:

- Firestore security rules and rule tests.
- Server-side Firebase ID-token verification for protected AI endpoints.
- Role-based and country-scoped authorization checks.
- Restrictions around private reporter contact information.
- Sanitization of AI responses and safe rendering in the interface.
- Prompt-boundary protections for untrusted community-submitted text.
- Audit logging for supported AI-agent activity.
- Human-approval guardrails for administrative drafts.

The repository's `walkthrough.md` documents a set of security fixes and verification work. These checks are useful evidence of ongoing security work, but they should not be interpreted as a guarantee that every production scenario has been independently audited. Review the security configuration before deploying your own instance.

## Run locally

### Requirements

- Node.js (a current version compatible with the dependencies)
- npm or Bun
- Access to the Firebase project/configuration used by the application
- A Gemini API key for AI-agent functionality

### 1. Clone the repository

```bash
git clone https://github.com/mkntech-bot/ECHO-Community-Issues-platform.git
cd ECHO-Community-Issues-platform
```

### 2. Install dependencies

With npm:

```bash
npm install
```

Or with Bun:

```bash
bun install
```

### 3. Configure environment variables

Use the supplied `.env.example` as a reference and create a local `.env` file. Set the values required by your environment, including:

- `GEMINI_API_KEY` — your Gemini API key, used by server-side AI functionality.
- `APP_URL` — the URL where the application is hosted, when required by the deployment environment.

Keep real credentials private. Do not commit your `.env` file, API keys, service-account credentials, or other secrets to GitHub. The Gemini key must remain server-side and must never be exposed through a `VITE_` frontend variable.

Configure Firebase Authentication, authorized domains, Firestore, and the required security rules in the Firebase project before testing authenticated features.

### 4. Start the development server

```bash
npm run dev
```

### 5. Run checks and build

TypeScript check:

```bash
npm run lint
```

Frontend production build:

```bash
npm run build
```

Build the Vercel API bundle:

```bash
npm run build:vercel-api
```

The Vercel build configuration runs the frontend build and API bundle build together.

---

## Deployment

The live ECHO application is deployed on Vercel:

**https://echo-weld-gamma.vercel.app/**

The repository includes a `vercel.json` configuration for the Vite frontend and server API routing. A deployment also requires correctly configured server-side environment variables and Firebase settings. Never place private API keys in client-side code or public repository files.

## Repository layout

```text
ECHO-Community-Issues-platform/
├── api/                    # Vercel API entry point
├── public/                 # Static public assets
├── server/                 # Server-side API and AI-agent logic
├── src/
│   ├── components/         # React components
│   ├── lib/                # Client-side utilities and services
│   ├── App.tsx             # Main application component
│   └── main.tsx            # Frontend entry point
├── firestore.rules         # Firestore security rules
├── firestore.rules.test.ts # Firestore rules tests
├── security_spec.md        # Security design notes
├── walkthrough.md          # Security review and verification notes
├── package.json
├── vite.config.ts
└── vercel.json
```

## Future development

ECHO is being developed with a long-term vision of becoming a reliable and accessible community issue reporting platform.

Future priorities include:

- Improving AI capabilities through more capable and reliable API services.
- Strengthening infrastructure, performance, and platform reliability.
- Establishing sustainable domain and deployment infrastructure.
- Improving accessibility and usability across devices and communities.
- Expanding responsibly while preserving privacy, security, and community trust.

The ambition is to make ECHO useful beyond a hackathon: a platform communities can rely on to make public issues visible and encourage meaningful action. Competition support or other funding could help accelerate this work, but the project's purpose remains solving a real community problem.

## Contributing

Ideas, feedback, and contributions are welcome. Please keep proposed changes aligned with ECHO's core purpose: public and community issue reporting.

## License

No open-source license has currently been specified. Unless a license is added to this repository, do not assume that the code is available for unrestricted reuse or redistribution.

---

**ECHO — Every community has a voice.**
