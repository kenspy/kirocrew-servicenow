/**
 * ServiceNow Developer — provisioner Scripted REST resource: POST /provision
 *
 * Lives in a GLOBAL-scope Scripted REST API (namespace x_kcrew_snd, resource
 * "provision"). The MCP backend caller (domains/provisioner) POSTs:
 *
 *   { "records": [ { "table": "<name>", "data": { ... } }, ... ],
 *     "scope_sysid": "<sys_scope sys_id>"     | null,
 *     "update_set_sysid": "<sys_update_set sys_id>" | null }
 *
 * Because this runs server-side in ONE execution context, gs.setCurrentApplicationId
 * and GlideUpdateSet.setCurrent actually apply to the inserts that follow — which a
 * stateless external Table API call cannot achieve. Prior context is always restored,
 * even on error.
 *
 * Returns: { "result": [ { table, sys_id?, scope, update_set, error? }, ... ] }
 *
 * NOTES (proven constraints from the reference project):
 *  - scope MUST be the sys_scope sys_id, not the "x_..." scope string.
 *  - Enable "Requires ES latest features" (ES12) on this resource.
 *  - Keep each resource body within the ~50KB script limit; split helpers into
 *    additional resources if this grows.
 */
(function process(request, response) {
  var body = request.body && request.body.data ? request.body.data : {};
  var records = body.records || [];
  var scopeSysId = body.scope_sysid || null;
  var updateSetSysId = body.update_set_sysid || null;

  var results = [];

  // --- capture prior context so we can restore it no matter what -----------
  var priorAppId = gs.getCurrentApplicationId();
  var priorUpdateSet = null;
  try {
    priorUpdateSet = new GlideUpdateSet().get(); // current set sys_id
  } catch (e) {
    priorUpdateSet = null;
  }

  try {
    // --- set target update set (if provided) -------------------------------
    if (updateSetSysId) {
      GlideUpdateSet.setCurrent(updateSetSysId);
    }
    // --- set target application scope (if provided) ------------------------
    if (scopeSysId) {
      gs.setCurrentApplicationId(scopeSysId);
    }

    var resolvedScope = scopeSysId || priorAppId;
    var resolvedUpdateSet = updateSetSysId || priorUpdateSet;

    // --- insert every record in this one transaction/context ---------------
    for (var i = 0; i < records.length; i++) {
      var rec = records[i];
      var out = { table: rec.table, scope: resolvedScope, update_set: resolvedUpdateSet };
      try {
        var gr = new GlideRecord(rec.table);
        if (!gr.isValid()) {
          out.error = "invalid table: " + rec.table;
          results.push(out);
          continue;
        }
        gr.initialize();
        var data = rec.data || {};
        for (var field in data) {
          if (data.hasOwnProperty(field)) {
            gr.setValue(field, data[field]);
          }
        }
        var sysId = gr.insert();
        if (sysId) {
          out.sys_id = sysId + "";
        } else {
          out.error = "insert failed (ACL or mandatory field?) for " + rec.table;
        }
      } catch (recErr) {
        out.error = ("" + recErr).substring(0, 500); // bounded, no stack leak
      }
      results.push(out);
    }
  } catch (fatal) {
    // whole-batch failure — annotate any records not yet processed
    for (var j = results.length; j < records.length; j++) {
      results.push({ table: records[j].table, error: "batch aborted: " + fatal });
    }
  } finally {
    // --- ALWAYS restore prior context, even on error ----------------------
    try {
      if (scopeSysId && priorAppId) {
        gs.setCurrentApplicationId(priorAppId);
      }
      if (updateSetSysId && priorUpdateSet) {
        GlideUpdateSet.setCurrent(priorUpdateSet);
      }
    } catch (restoreErr) {
      gs.error("[servicenow-developer provisioner] context restore failed: " + restoreErr);
    }
  }

  response.setStatus(200);
  response.setBody({ result: results });
})(request, response);
