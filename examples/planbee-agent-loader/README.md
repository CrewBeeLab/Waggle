# PlanBee Agent Loader Example

This example shows the product-side shape PlanBee Backend uses to create a BeeLoop run. PlanBee Web does not call BeeLoop directly; it sends user messages to PlanBee Backend, which persists chat state and calls `/beeloop/v1/runs`.

The callback URL is an internal PlanBee Backend endpoint. PlanBee Backend forwards simplified cards/events to PlanBee Web over its own SSE/channel layer.
