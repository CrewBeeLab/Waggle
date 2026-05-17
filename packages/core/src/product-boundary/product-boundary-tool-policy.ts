import type { ProductBoundaryManifest, ToolDefinition } from "@crewbeelab/beeloop-sdk";

export function isToolAllowedByProductBoundary(toolName: string, productBoundary: ProductBoundaryManifest): boolean {
  if (toolName.startsWith("beeloop.")) {
    return true;
  }

  return productBoundary.toolProvider.allowedToolNamespaces.some((namespace) => toolName.startsWith(namespace));
}

export function validateToolRegistryAgainstProductBoundary(toolDefinitions: readonly ToolDefinition[], productBoundary: ProductBoundaryManifest): string[] {
  const errors: string[] = [];

  for (const toolDefinition of toolDefinitions) {
    if (!isToolAllowedByProductBoundary(toolDefinition.name, productBoundary)) {
      errors.push(`tool is outside Product Boundary allowed namespaces: ${toolDefinition.name}`);
    }
    if (toolDefinition.directBusinessWrite && productBoundary.businessEffects.directWriteByAgentAllowed === false) {
      errors.push(`direct business write tool is forbidden by Product Boundary: ${toolDefinition.name}`);
    }
  }

  return errors;
}
