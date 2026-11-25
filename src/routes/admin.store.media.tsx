import {createFileRoute} from "@tanstack/react-router";
import {MediaLibrary} from "@/components/admin/MediaLibrary";
export const Route=createFileRoute("/admin/store/media")({component:MediaPage});
function MediaPage(){return <main className="mx-auto max-w-7xl p-4 sm:p-6"><MediaLibrary/></main>}
