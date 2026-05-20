import type { BeeLoopMvpRepositories } from "../repositories.js";
import { createRepositorySetWithFactory } from "../repository-set.js";
import type { RepositorySetFactory } from "../repository-set.js";

export type { RepositoryKeyOf, RepositorySetFactory } from "../repository-set.js";
export { createRepositorySetWithFactory } from "../repository-set.js";

export type MvpRepositoryFactory = RepositorySetFactory;

export function createMvpRepositoriesWithFactory(factory: MvpRepositoryFactory): BeeLoopMvpRepositories {
  return createRepositorySetWithFactory(factory);
}
