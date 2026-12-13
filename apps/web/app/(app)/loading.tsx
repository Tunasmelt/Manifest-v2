import { Skeleton, SkeletonList } from "@/components/ui/Skeleton";

/** Route loading: page-shaped placeholders instead of a bare "Loading…" label. */
export default function AppLoading() {
  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-10">
      <div aria-hidden className="flex flex-col gap-3">
        <Skeleton width={96} height={10} />
        <Skeleton width="45%" height={30} />
      </div>
      <SkeletonList count={4} label="Loading page" />
    </div>
  );
}
