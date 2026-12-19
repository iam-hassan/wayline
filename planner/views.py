import json

from django.conf import settings
from django.http import FileResponse, JsonResponse
from django.views.decorators.http import require_GET, require_POST

from .provider import Unavailable, search
from .trips import InvalidTrip, plan


def index(request):
    index_file = settings.DIST / "index.html"
    if not index_file.exists():
        return JsonResponse(
            {"message": "Run npm run build in frontend or open the Vite dev server."}
        )
    return FileResponse(index_file.open("rb"))


@require_GET
def cities(request):
    query = request.GET.get("q", "").strip()
    if not 2 <= len(query) <= 90 or len(query.partition(",")[0].strip()) < 2:
        return JsonResponse({"cities": []})
    try:
        return JsonResponse({"cities": search(query)})
    except Unavailable as exc:
        return JsonResponse({"error": str(exc)}, status=503)


@require_POST
def trips(request):
    if request.content_type != "application/json":
        return JsonResponse({"error": "Send application/json."}, status=415)
    try:
        return JsonResponse(
            plan(json.loads(request.body)), json_dumps_params={"separators": (",", ":")}
        )
    except (ValueError, UnicodeDecodeError, RecursionError):
        return JsonResponse({"error": "Invalid JSON."}, status=400)
    except InvalidTrip as exc:
        return JsonResponse({"error": str(exc)}, status=400)
    except Unavailable as exc:
        return JsonResponse({"error": str(exc)}, status=503)
