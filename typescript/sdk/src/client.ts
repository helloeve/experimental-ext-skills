import {
  ListGroupsResultSchema,
  ListGroupsResult,
  ActivateGroupResultSchema,
  ActivateGroupResult
} from "./types.js";

export class GroupsClient {
  constructor(private client: any) {}

  async listGroups(cursor?: string) {
    return this.client.request(
      {
        method: "groups/list",
        params: cursor ? { cursor } : undefined
      } as any,
      ListGroupsResultSchema as any
    ) as Promise<ListGroupsResult>;
  }

  async activateGroup(name: string) {
    return this.client.request(
      {
        method: "groups/activate",
        params: { name }
      } as any,
      ActivateGroupResultSchema as any
    ) as Promise<ActivateGroupResult>;
  }
}
