import { Data, Schema } from "effect";

export const InvasionTargetSchema = Schema.Struct({
  warId: Schema.NonEmptyString,
  invaderId: Schema.NonEmptyString,
  areaId: Schema.NonEmptyString,
  month: Schema.String.check(Schema.isPattern(/^\d{4}-(0[1-9]|1[0-2])$/)),
});

export type InvasionTarget = typeof InvasionTargetSchema.Type;

export class InvasionNotAtWar extends Data.TaggedError("InvasionNotAtWar")<{
  readonly warId: string;
  readonly invaderId: string;
}> {}

export class InvasionTargetNotEnemy extends Data.TaggedError("InvasionTargetNotEnemy")<{
  readonly warId: string;
  readonly areaId: string;
}> {}

export class InvasionTargetProtected extends Data.TaggedError("InvasionTargetProtected")<{
  readonly warId: string;
  readonly areaId: string;
}> {}

export class InvasionOutOfRange extends Data.TaggedError("InvasionOutOfRange")<{
  readonly warId: string;
  readonly areaId: string;
  readonly distanceKm: number | null;
  readonly rangeNm: number;
}> {}

export class InvasionTargetMissing extends Data.TaggedError("InvasionTargetMissing")<{
  readonly warId: string;
  readonly invaderId: string;
}> {}

export type InvasionSelectionError =
  | InvasionNotAtWar
  | InvasionTargetNotEnemy
  | InvasionTargetProtected
  | InvasionOutOfRange;

export type InvasionSelectionErrorTag = InvasionSelectionError["_tag"] | "InvasionTargetMissing";

export function invasionTargetsOf(wars: {
  readonly invasionTargets?: readonly InvasionTarget[] | undefined;
}): readonly InvasionTarget[] {
  return wars.invasionTargets ?? [];
}

export function withInvasionTarget(
  targets: readonly InvasionTarget[],
  target: InvasionTarget,
): InvasionTarget[] {
  return [
    ...targets.filter((t) => !(t.warId === target.warId && t.invaderId === target.invaderId)),
    target,
  ].sort(
    (a, b) =>
      (a.warId < b.warId ? -1 : a.warId > b.warId ? 1 : 0) ||
      (a.invaderId < b.invaderId ? -1 : a.invaderId > b.invaderId ? 1 : 0),
  );
}

export function withoutInvasionTarget(
  targets: readonly InvasionTarget[],
  warId: string,
  invaderId: string,
): InvasionTarget[] {
  return targets.filter((t) => !(t.warId === warId && t.invaderId === invaderId));
}
