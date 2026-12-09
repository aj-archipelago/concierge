import CanvasAppletPreview from "@/src/components/applets/CanvasAppletPreview";

export default async function Page({ params, searchParams }) {
    const { id } = await params;
    const { view = "draft" } = await searchParams;
    return <CanvasAppletPreview key={id + ":" + view} id={id} view={view} />;
}
