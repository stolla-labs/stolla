# Community settings history

Point STOLLA_HISTORY_DIR at a writable persistent volume shared by all web instances. The default is .stolla-history under the web working directory. Use persistent storage in production, as a temporary serverless filesystem loses history across deployments.

After metadata publication the owner signs a field summary with the connected wallet. Only changed field names, previous and new character counts, actor and timestamp enter the public log. Equal lengths can represent an edit. The endpoint checks the registry owner, signature, network and a five-minute time window. Replays of a timestamp cannot append twice. Readers see the latest 100 entries without wallet access. This records site settings edits and does not reconstruct on-chain history.
