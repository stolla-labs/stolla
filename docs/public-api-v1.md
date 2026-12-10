# Public Read-Only API v1

Unauthenticated read-only JSON endpoints for community governance data. Responses strip internal/operator secrets and webhook URLs, return `404` for unknown resources, `503` when Soroban RPC or registry reads degrade, and `429` if per-IP limits are exceeded.

## Endpoints

- `GET /api/v1/communities/{id}` - Community metadata, contracts, and governance parameters.
- `GET /api/v1/communities/{id}/proposals` - Recent proposals for that community's Governor.
- `GET /api/v1/communities/{id}/proposals/{pid}` - Single proposal detail.

## Example usage

```bash
curl -sS https://your-stolla-host/api/v1/communities/<COMMUNITY_ID> | jq
curl -sS https://your-stolla-host/api/v1/communities/<COMMUNITY_ID>/proposals | jq
curl -sS https://your-stolla-host/api/v1/communities/<COMMUNITY_ID>/proposals/<PROPOSAL_HEX> | jq
```

## OpenAPI 3.1 Snippet

```yaml
openapi: 3.1.0
info:
  title: Stolla Public Governance Read API
  version: "1.0.0"
paths:
  /api/v1/communities/{id}:
    get:
      summary: Get community summary
      responses:
        "200":
          description: Public community DTO
        "404":
          description: Community not found
        "503":
          description: Registry or RPC unavailable
  /api/v1/communities/{id}/proposals:
    get:
      summary: List recent community proposals
      responses:
        "200":
          description: Proposal array
        "404":
          description: Community not found
        "503":
          description: Proposal discovery unavailable
  /api/v1/communities/{id}/proposals/{pid}:
    get:
      summary: Get proposal detail
      responses:
        "200":
          description: Proposal detail DTO
        "404":
          description: Community or proposal not found
        "503":
          description: Proposal discovery unavailable
```
