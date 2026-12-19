# UNREACHABLE-01 investigation (2026-12-19)

Source: blind-spot-20261219T074109282Z-commander-2.json, build blind-spot-tactical-1, seed3527692509/mulberry32-v1. Three UNREACHABLE_TARGET outcomes all concern enemy2-e10 on game floor2 (floorEpoch floor-3):
- Request6, order index2, response49189.7ms.
- Request7, order index0, response60296.4ms.
- Request8, order index0, response71363.1ms.

## Finding and evidence boundary

Exact original causes are **UNDETERMINED**. The historical export replaces each rejected order with {index,invalid:true,enemyId}; neither command type nor target survives. Raw upstream responses are not retained. TacticalIntent prose is not the missing order and must not be used to invent it. The last position sample before a response is also not its exact validation-time position.

Offline reconstruction uses the recorded seed and existing validator without assigning tasks or opening real doors. For each request, probe its exact request-snapshot position and its last prior tactical position. At each of these six positions, all25 hypothetical MOVE-to-room-center targets pass:150/150. All six starting positions are legal with original static furniture retained. The validator's normal open-door copies are used, as in actual validation. Full results, furniture bounds and source SHA256: measurements/unreachable-01.json.

This did not reproduce a general source-room blockage or disconnected room-center navigation. It does **not** establish that the original three were AI mistakes, furniture-blocked, navigation bugs, or even MOVE commands; arbitrary target points/SEARCH plans and validation-time movement were not replayed. Geometry changes outside the retained initial map are not reconstructed. There is no evidence to justify weakening collision rules, snapping model targets or changing navigation.

## Fix made

The confirmed defect is diagnostic evidence loss. For future known-enemy UNREACHABLE_TARGET rejections, retain fixed geometry.stage and exact validation sourcePosition (room-local roomId/x/y) through validator -> dispatcher -> SessionLog -> JSON. Nine stages distinguish PATROL_GRAPH, ROOM_GRAPH, START_PORTAL_MISSING, START_PORTAL, DOOR_MISSING, LOCAL_APPROACH, PORTAL_CROSSING, SEARCH_PLAN and LOCAL_TARGET.

For such staged rejections, preserve only strictly normalized MOVE/GUARD/SEARCH/PATROL orders with numeric in-map room IDs. Keep invalid:true to show these were rejected, not applied. Unknown enemies, malformed shapes, extra fields, unknown stages and arbitrary raw response fields stay redacted. INVESTIGATE clue identifiers remain redacted by this exception. Fixed stage/source/order are diagnostics only; normal per-order acceptance, navigation, model feedback/context, limits and no-mutation behavior are unchanged.

Existing schemaVersion1 logs remain readable. Old exports cannot recover missing targets retroactively. To finish exact attribution, a fresh export with this diagnostic patch is needed; no new real API calls were performed or authorized by this investigation.

## Offline reproduction

Run from original project, with an explicit log file path. The tool never loads credentials or calls an upstream provider.

PowerShell: `node.exe tools/investigate-unreachable.cjs 'C:\Users\ASAUS\Downloads\blind-spot-20261219T074109282Z-commander-2.json' --write`

Git Bash: `node.exe tools/investigate-unreachable.cjs 'C:/Users/ASAUS/Downloads/blind-spot-20261219T074109282Z-commander-2.json' --write`

Result:6 positions,150 probes,0 rejected hypothetical centers. --write updates only the investigation measurement. This is a bounded static diagnostic, not full game replay or a statistical gameplay benchmark.
