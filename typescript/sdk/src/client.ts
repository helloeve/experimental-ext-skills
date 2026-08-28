import {
  ListGroupsResultSchema,
  ListGroupsResult,
  GetGroupResultSchema,
  GetGroupResult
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

  /**
   * Fetch a group's instructions and scoped primitives. This is a stateless
   * read — it does not change server state. The caller decides whether and
   * when to surface the returned primitives to the model.
   */
  async getGroup(name: string) {
    return this.client.request(
      {
        method: "groups/get",
        params: { name }
      } as any,
      GetGroupResultSchema as any
    ) as Promise<GetGroupResult>;
  }
}
