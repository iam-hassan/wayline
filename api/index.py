"""Vercel function entry point. The built web client is served by its CDN."""

from planner.wsgi import application as app

__all__ = ["app"]
