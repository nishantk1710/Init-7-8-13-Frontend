import { MATERIALS_TABLE_COLUMNS } from "@/components/materials/materials-loading"
import { Bone, SkeletonFilters, SkeletonPage, SkeletonTable } from "@/components/shared/page-skeleton"

/**
 * Materials while it is read (materials-page.tsx): the header, the four dropdowns (All, plant, MRP type,
 * criticality) and the search, the table and its pager, in bones (components/shared/page-skeleton.tsx).
 */
export default function Loading() {
  return (
    <SkeletonPage label="Loading Materials" header={{ actions: true }}>
      <SkeletonFilters fields={[208, 224, 192, 192, 288]} />
      <SkeletonTable rows={10} columns={MATERIALS_TABLE_COLUMNS} />
      <Bone className="h-2.5 w-64" />
    </SkeletonPage>
  )
}
