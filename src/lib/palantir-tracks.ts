export interface DocsTrackPreset {
  id: string;
  label: string;
  badge: string;
  suggestedTitle: string;
  recommendedPersonaId: string;
  description: string;
  urls: string[];
}

export const PALANTIR_DOC_TRACKS: DocsTrackPreset[] = [
  {
    id: "palantir-foundry-core",
    label: "Foundry Core & Architecture",
    badge: "Foundry",
    suggestedTitle: "Palantir Foundry Core Architecture & Terminology Fluency",
    recommendedPersonaId: "fde",
    description:
      "Palantir's engineer-reviewed Foundry platform summary for LLMs, core concepts, and platform architecture.",
    urls: [
      "https://palantir.com/docs/foundry/getting-started/foundry-platform-summary-llm/",
      "https://palantir.com/docs/foundry/getting-started/introductory-concepts/",
    ],
  },
  {
    id: "palantir-ontology",
    label: "Ontology, Objects & Actions",
    badge: "Ontology",
    suggestedTitle: "Palantir Ontology & Operational Decision-Making Fluency",
    recommendedPersonaId: "fde",
    description:
      "Object types, link types, action types, interfaces, Ontology Manager, and Ontology-aware applications.",
    urls: [
      "https://palantir.com/docs/foundry/ontology/overview/",
      "https://palantir.com/docs/foundry/ontology/core-concepts/",
      "https://palantir.com/docs/foundry/ontology/why-ontology/",
      "https://palantir.com/docs/foundry/ontology/applications/",
    ],
  },
  {
    id: "palantir-aip",
    label: "AIP & LLM Workflows",
    badge: "AIP",
    suggestedTitle: "Palantir AIP & Enterprise AI Operations Fluency",
    recommendedPersonaId: "solutions-engineer",
    description:
      "Artificial Intelligence Platform overview, supported LLMs, LLM-provider compatible proxy APIs, and operational AI.",
    urls: [
      "https://palantir.com/docs/foundry/aip/overview/",
      "https://palantir.com/docs/foundry/aip/supported-llms/",
      "https://palantir.com/docs/foundry/aip/llm-provider-compatible-apis/",
    ],
  },
  {
    id: "palantir-dev-osdk",
    label: "Dev Toolchain, OSDK & MCP",
    badge: "OSDK / API",
    suggestedTitle: "Palantir Developer Toolchain, OSDK & MCP Fluency",
    recommendedPersonaId: "staff-architect",
    description:
      "Ontology SDK (OSDK), Foundry Platform REST APIs v2, Developer Console, and Palantir MCP workflows.",
    urls: [
      "https://palantir.com/docs/foundry/dev-toolchain/overview/",
      "https://palantir.com/docs/foundry/palantir-mcp/overview/",
      "https://palantir.com/docs/foundry/api/v2/general/overview/introduction/",
    ],
  },
  {
    id: "palantir-pipelines",
    label: "Pipeline Builder & Data",
    badge: "Pipelines",
    suggestedTitle: "Palantir Pipeline Builder & Data Engineering Fluency",
    recommendedPersonaId: "senior-ic",
    description:
      "Batch & streaming transforms, input datasets, data expectations, branching, and pipeline outputs.",
    urls: [
      "https://palantir.com/docs/foundry/pipeline-builder/overview/",
      "https://palantir.com/docs/foundry/pipeline-builder/transforms-overview/",
      "https://palantir.com/docs/foundry/pipeline-builder/datasets-overview/",
      "https://palantir.com/docs/foundry/pipeline-builder/dataexpectations-overview/",
    ],
  },
  {
    id: "palantir-workshop",
    label: "Workshop Operational Apps",
    badge: "Workshop",
    suggestedTitle: "Palantir Workshop Operational Applications Fluency",
    recommendedPersonaId: "fde",
    description:
      "Building interactive operational apps on top of the Ontology using Workshop modules, variables, and widgets.",
    urls: [
      "https://palantir.com/docs/foundry/workshop/overview/",
      "https://palantir.com/docs/foundry/workshop/getting-started/",
      "https://palantir.com/docs/foundry/workshop-widgets/overview/",
    ],
  },
  {
    id: "palantir-apollo",
    label: "Apollo & Fleet Deployment",
    badge: "Apollo",
    suggestedTitle: "Palantir Apollo Continuous Deployment & Hub/Spoke Fluency",
    recommendedPersonaId: "staff-architect",
    description:
      "Hub and Spoke environments, Plans, Modules, Release Channels, and autonomous fleet management.",
    urls: [
      "https://palantir.com/docs/apollo/core/overview/",
      "https://palantir.com/docs/apollo/apollo-getting-started/introduction-welcome/",
      "https://palantir.com/docs/apollo/managing-environments/overview/",
    ],
  },
];
