import {
  ListGroupsRequestSchema,
  ActivateGroupRequestSchema,
  Group,
  GroupContents
} from "./types.js";

export interface ServerGroup {
  group: Group;
  /**
   * Optional. A group MAY omit instructions — e.g. a primitives-only toolset
   * that only needs to reveal its scoped tools on activation.
   */
  instructions?: (params: { name: string }) => string | Promise<string>;
  contents?: (params: { name: string }) => GroupContents | Promise<GroupContents>;
}

/**
 * A helper to register handlers for the `io.modelcontextprotocol/groups`
 * extension on a standard Server.
 */
export function setupGroups(server: any, groups: ServerGroup[]) {
  server.setRequestHandler(ListGroupsRequestSchema, async () => {
    return {
      groups: groups.map(g => g.group),
    };
  });

  server.setRequestHandler(ActivateGroupRequestSchema, async (request: any) => {
    const name = request.params.name;
    const g = groups.find((gr) => gr.group.name === name);

    if (!g) {
      throw new Error(`Group not found: ${name}`);
    }

    const instructions = g.instructions ? await g.instructions({ name }) : undefined;
    const contents = g.contents ? await g.contents({ name }) : undefined;

    // An activation carries no meaning without at least one of these.
    if (instructions === undefined && contents === undefined) {
      throw new Error(
        `Group '${name}' activated with neither instructions nor contents`
      );
    }

    return {
      ...(instructions !== undefined ? { instructions } : {}),
      ...(contents !== undefined ? { contents } : {}),
    };
  });
}
