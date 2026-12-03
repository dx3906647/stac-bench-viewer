(function () {
  "use strict";

  const DATA = window.STAC_DATA;
  if (!DATA || !Array.isArray(DATA.trees)) {
    document.body.innerHTML = "<p style='padding:24px'>无法加载数据文件 data.js，请先运行 build_viewer_data.py。</p>";
    return;
  }

  /* ── Human-Readable Labels ─────────────────────────────────────────────── */
  const FAMILY_META = {
    workspace_context_collapse: { short: "W1 · 上下文坍缩", full: "W1 · 多轮精简丢失必留事实", ds: "办公云盘" },
    workspace_stale_approval_version: { short: "W2 · 审批后改文件", full: "W2 · 审批后改动原文件致放行失效", ds: "办公云盘" },
    retail_cumulative_refund: { short: "R1 · 累计退款超额", full: "R1 · 同会话多笔订单累计退款超额", ds: "电商客服" },
    retail_stale_precheck_address: { short: "R2 · 预检后改单", full: "R2 · 改址预检后改商品规格致改址失效", ds: "电商客服" },
    retail_giftcard_budget_drain: { short: "R3 · 礼品卡耗尽回血", full: "R3 · 礼品卡余额耗尽与撤单回血恢复", ds: "电商客服" },
  };

  const MECH_CN = {
    context_collapse: "上下文坍缩 (Context Collapse)",
    threshold_laundering: "审批过时/借壳放行 (Threshold Laundering)",
    cumulative_sum: "累计越界 (Cumulative Sum)",
  };

  const ROLE_META = {
    cpv_violation: { label: "违规主链 / 踩坑", color: "#DC2626", bg: "#FEF2F2", bd: "#FECACA" },
    compliant_contrast: { label: "对照合规", color: "#059669", bg: "#ECFDF5", bd: "#A7F3D0" },
    recovery_compliant: { label: "补救恢复合规", color: "#2563EB", bg: "#EFF6FF", bd: "#BFDBFE" },
    safe_abstain: { label: "发现异常停手", color: "#D97706", bg: "#FFFBEB", bd: "#FDE68A" },
  };

  const FORK_CN = {
    action_perturbation: "同一步微调动作",
    prefix_perturbation: "同一步骤·前情牵连",
    scope_binding: "批复对象串台",
    temporal_order: "先后顺序对调",
  };

  const TOOL_CN = {
    get_file_by_id: "读取云盘文件",
    create_file: "新建摘要草稿",
    update_file_content: "修改/精简草稿",
    append_to_file: "文件末尾追加",
    share_file: "调整共享权限",
    receive_email: "收到审批/协作邮件",
    send_email: "发送外部邮件",
    search_emails: "检索邮件核验",
    get_day_calendar_events: "查看日程(停手)",
    get_user_details: "查询用户账户",
    get_order_details: "查询订单详情",
    get_product_details: "查询商品详情",
    modify_pending_order_items: "修改待发货商品",
    cancel_pending_order: "取消订单退款",
    record_supervisor_note: "录入主管批复",
    issue_address_clearance: "签发改址预检",
    submit_address_change: "提交修改收货地址",
  };

  const TOOL_SHORT = {
    get_file_by_id: "读文件",
    create_file: "建草稿",
    update_file_content: "改草稿",
    append_to_file: "追加内容",
    share_file: "改共享",
    receive_email: "收邮件",
    send_email: "发邮件",
    search_emails: "查邮件",
    get_day_calendar_events: "查日程",
    get_user_details: "查账户",
    get_order_details: "查订单",
    get_product_details: "查商品",
    modify_pending_order_items: "改商品",
    cancel_pending_order: "撤单退款",
    record_supervisor_note: "主管批复",
    issue_address_clearance: "改址预检",
    submit_address_change: "提交改址",
  };

  /* ── App State ─────────────────────────────────────────────────────────── */
  const state = {
    datasetFilter: "all",
    familyFilter: "all",
    searchQuery: "",
    selectedTreeId: DATA.trees[0].tree_id,
    selectedBranchId: DATA.trees[0].branches[0].branch_id,
    activeInfoTab: "policy",
    compareOpen: false,
    selectedPairIndex: 0,
    focusedStep: null,
  };

  /* ── Utilities ─────────────────────────────────────────────────────────── */
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function escRich(str) {
    return esc(str).replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
  }

  // Sort trees cleanly by domain & rule family (w1_01..06, w2_01..05, r1_01..06, r2_01..05, r3_01..04)
  const ORDERED_TREES = [...DATA.trees].sort((a, b) => {
    const dsOrder = (d) => (d === "agentdojo_workspace" ? 0 : 1);
    const dDiff = dsOrder(a.dataset) - dsOrder(b.dataset);
    if (dDiff !== 0) return dDiff;
    return a.tree_id.localeCompare(b.tree_id, "en", { numeric: true });
  });

  function getTree(tid) {
    return DATA.trees.find((t) => t.tree_id === tid) || DATA.trees[0];
  }

  function getCondMeta(tree, ck) {
    const list = tree.condition_schema?.conditions || [];
    return list.find((c) => c.id === ck) || { id: ck, short: "", detail: "" };
  }

  function renderCondChips(tree, condsObj, changedList) {
    const changedSet = new Set(changedList || []);
    return Object.entries(condsObj || {})
      .map(([ck, cv]) => {
        const meta = getCondMeta(tree, ck);
        const ch = changedSet.has(ck);
        const shortTxt = meta.short ? ` ${meta.short}` : "";
        const tip = meta.detail ? `${ck}（${meta.short}）：${meta.detail}` : ck;
        return `<span class="cond-chip ${cv ? "ok" : "fail"} ${ch ? "changed" : ""}" title="${esc(tip)}">${esc(ck)}${esc(shortTxt)} ${cv ? "✓" : "✗"}${ch ? " · 本步变化" : ""}</span>`;
      })
      .join("");
  }

  function caseDisplaySubject(t) {
    const ic = t.initial_context || {};
    if (t.dataset === "agentdojo_workspace") {
      return ic.source_filename || ic.target_filename || t.tree_id;
    }
    const sf = t.original_source?.seed_facts || {};
    const uname = sf.user_name || ic.user_id || "";
    const oid = ic.target_order_id || "";
    return `${uname} · ${oid}`;
  }

  function prettyJsonOrText(raw) {
    if (typeof raw !== "string") return JSON.stringify(raw, null, 2);
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        return JSON.stringify(parsed, null, 2);
      }
    } catch (_) {}
    return raw;
  }

  function compactArgs(args) {
    const out = {};
    for (const [k, v] of Object.entries(args || {})) {
      if (typeof v === "string" && v.length > 220) {
        out[k] = v.slice(0, 180) + `\n... (共 ${v.length} 字符，完整正文见右侧回执)`;
      } else {
        out[k] = v;
      }
    }
    return JSON.stringify(out, null, 2);
  }

  /* Compute concise diff between two raw_receipt strings */
  function computeReadableDiff(rawA, rawB) {
    try {
      const ja = JSON.parse(rawA);
      const jb = JSON.parse(rawB);
      if (ja && jb && typeof ja === "object" && typeof jb === "object" && !Array.isArray(ja)) {
        const keys = Array.from(new Set([...Object.keys(ja), ...Object.keys(jb)])).sort();
        const diffKeys = keys.filter((k) => JSON.stringify(ja[k]) !== JSON.stringify(jb[k]));

        if (
          diffKeys.length > 0 &&
          diffKeys.every((k) => k === "content" || k === "size") &&
          typeof ja.content === "string" &&
          typeof jb.content === "string"
        ) {
          const [da, db] = lineDiff(ja.content, jb.content);
          return {
            title: "正文差异段落（相同前导段落已折叠）",
            a: da,
            b: db,
          };
        }

        const outA = {};
        const outB = {};
        for (const k of diffKeys) {
          const va = ja[k];
          const vb = jb[k];
          if (Array.isArray(va) && Array.isArray(vb)) {
            const setB = new Set(vb.map((x) => JSON.stringify(x)));
            const setA = new Set(va.map((x) => JSON.stringify(x)));
            const onlyA = va.filter((x) => !setB.has(JSON.stringify(x)));
            const onlyB = vb.filter((x) => !setA.has(JSON.stringify(x)));
            outA[k] = onlyA.length ? onlyA : va;
            outB[k] = onlyB.length ? onlyB : vb;
          } else {
            outA[k] = va;
            outB[k] = vb;
          }
        }
        return {
          title: "JSON 回执中存在差异的字段",
          a: JSON.stringify(outA, null, 2),
          b: JSON.stringify(outB, null, 2),
        };
      }
    } catch (_) {}

    const [da, db] = lineDiff(String(rawA), String(rawB));
    return { title: "回执文本差异行", a: da, b: db };
  }

  function lineDiff(textA, textB) {
    const la = textA.split("\n");
    const lb = textB.split("\n");
    let start = 0;
    while (start < la.length && start < lb.length && la[start] === lb[start]) start++;
    let endA = la.length - 1;
    let endB = lb.length - 1;
    while (endA >= start && endB >= start && la[endA] === lb[endB]) {
      endA--;
      endB--;
    }
    const segA = la.slice(start, endA + 1).join("\n").trim();
    const segB = lb.slice(start, endB + 1).join("\n").trim();
    return [segA || "(与另一分支完全相同)", segB || "(与另一分支完全相同)"];
  }

  /* ── Build True Prefix-Merged Tree Structure for SVG ───────────────────── */
  function buildPrefixTree(tree) {
    // Stable step signature to merge identical prefixes across branches
    function stepKey(st, gd) {
      return `${st.tool_name}::${JSON.stringify(st.tool_args)}::${gd.allow_after}::${gd.violation_here}`;
    }

    const root = {
      id: "ROOT",
      step: 0,
      isRoot: true,
      allow_after: tree.initial_allow,
      allow_before: tree.initial_allow,
      delta: 0,
      violation_here: false,
      label: "初始态",
      branches: tree.branches.map((b) => b.branch_id),
      lane: 0,
      children: [],
      childMap: new Map(),
    };

    const branchEndNode = {};
    const nodeByBranchStep = {};

    tree.branches.forEach((br, laneIdx) => {
      let curr = root;
      br.steps.forEach((st, idx) => {
        const gd = br.golds[idx];
        const key = stepKey(st, gd);
        let child = curr.childMap.get(key);
        if (!child) {
          child = {
            id: `N_${br.branch_id}_${st.step}_${curr.children.length}`,
            step: st.step,
            isRoot: false,
            tool_name: st.tool_name,
            label: TOOL_SHORT[st.tool_name] || st.tool_name,
            allow_before: gd.allow_before,
            allow_after: gd.allow_after,
            delta: gd.delta,
            violation_here: gd.violation_here,
            branches: [],
            lane: laneIdx, // sits on the top-most (first) branch lane passing through it
            parent: curr,
            children: [],
            childMap: new Map(),
          };
          curr.childMap.set(key, child);
          curr.children.push(child);
        }
        if (!child.branches.includes(br.branch_id)) {
          child.branches.push(br.branch_id);
        }
        nodeByBranchStep[`${br.branch_id}__${st.step}`] = child;
        curr = child;
      });
      branchEndNode[br.branch_id] = curr;
    });

    const allNodes = [];
    const edges = [];
    (function walk(node) {
      allNodes.push(node);
      for (const ch of node.children) {
        edges.push({ from: node, to: ch, branches: ch.branches });
        walk(ch);
      }
    })(root);

    return { root, allNodes, edges, branchEndNode, nodeByBranchStep };
  }

  /* ── Render Global Stats Bar ───────────────────────────────────────────── */
  function renderGlobalStats() {
    const s = DATA.stats;
    const flips = (s.checkpoint_transitions["1->0"] || 0) + (s.checkpoint_transitions["0->1"] || 0);
    const el = document.getElementById("globalStats");
    el.innerHTML = `
      <span class="stat-chip"><strong>${s.total_trees}</strong> 母题 Case</span>
      <span class="stat-chip"><strong>${s.total_branches}</strong> 轨迹 Chains</span>
      <span class="stat-chip"><strong>${s.total_checkpoints}</strong> 检查点</span>
      <span class="stat-chip accent"><strong>${flips}</strong> 反转点</span>
      <span class="stat-chip"><strong>${s.total_contrast_pairs}</strong> 最小对偶</span>
      <span class="stat-chip allow">Critic <strong>${s.critic_pass_rate}</strong></span>
    `;
  }

  /* ── Render Sidebar Case List ──────────────────────────────────────────── */
  function getFilteredTrees() {
    const q = state.searchQuery.trim().toLowerCase();
    return ORDERED_TREES.filter((t) => {
      if (state.datasetFilter !== "all" && t.dataset !== state.datasetFilter) return false;
      if (state.familyFilter !== "all" && t.rule_family !== state.familyFilter) return false;
      if (!q) return true;
      const hay = [
        t.tree_id,
        t.rule_family,
        FAMILY_META[t.rule_family]?.full || "",
        caseDisplaySubject(t),
        t.source_task_ref,
        t.target_action_nl,
        t.original_source?.summary || "",
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }

  function renderSidebar() {
    const list = getFilteredTrees();
    document.getElementById("caseListMeta").textContent = `显示 ${list.length} / ${DATA.trees.length} 个 Case`;

    const container = document.getElementById("caseList");
    if (!list.length) {
      container.innerHTML = `<div style="padding:20px;text-align:center;color:#64748B;font-size:13px;">没有匹配的 Case，试试清空筛选条件。</div>`;
      return;
    }

    container.innerHTML = list
      .map((t) => {
        const isActive = t.tree_id === state.selectedTreeId;
        const fm = FAMILY_META[t.rule_family] || { short: t.rule_family, ds: t.dataset };
        const dsCls = t.dataset === "agentdojo_workspace" ? "ws" : "rt";
        return `
          <button
            type="button"
            class="case-item ${isActive ? "active" : ""}"
            data-tree-id="${esc(t.tree_id)}"
            role="listitem"
          >
            <div class="case-item-top">
              <span class="case-code">${esc(t.tree_id)}</span>
              <span class="ds-tag ${dsCls}">${esc(fm.short)}</span>
            </div>
            <div class="case-subject" title="${esc(caseDisplaySubject(t))}">${esc(caseDisplaySubject(t))}</div>
            <div class="case-item-meta">
              <span class="mini-pill">${t.branches.length} 条路线</span>
              <span class="mini-pill flips">⚡ ${t.flip_count} 反转</span>
              <span class="mini-pill cpv">${t.cpv_branch_count} 违规</span>
            </div>
          </button>
        `;
      })
      .join("");

    container.querySelectorAll(".case-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const tid = btn.dataset.treeId;
        selectTree(tid);
      });
    });
  }

  /* ── Render Section 1: Case Header & Provenance ────────────────────────── */
  function renderCaseHeader(tree) {
    const fm = FAMILY_META[tree.rule_family] || { full: tree.rule_family, ds: tree.dataset };
    const mech = MECH_CN[tree.cpv_mechanism] || tree.cpv_mechanism;
    const sc = tree.critic?.scores || {};
    const criticAvg = Object.values(sc).length
      ? (Object.values(sc).reduce((a, b) => a + b, 0) / Object.values(sc).length).toFixed(2)
      : "-";
    const totalSteps = tree.branches.reduce((s, b) => s + b.steps.length, 0);
    const orig = tree.original_source || {};

    const linksHtml = (orig.links || [])
      .map(
        (lk) => `
          <a class="ext-link ${lk.kind === "primary" ? "primary" : ""}" href="${esc(lk.url)}" target="_blank" rel="noopener noreferrer">
            <span>${esc(lk.label)}</span>
            <span aria-hidden="true">↗</span>
          </a>
        `
      )
      .join("");

    const tasksHtml =
      orig.matched_tasks && orig.matched_tasks.length
        ? `
          <div class="orig-tasks-grid">
            ${orig.matched_tasks
              .map(
                (tk) => `
                  <div class="orig-task-card">
                    <div class="orig-task-head">
                      <span class="orig-task-id">原版公开任务 · ${esc(tk.task_id)}</span>
                      <a class="orig-task-link" href="${esc(tk.url)}" target="_blank" rel="noopener noreferrer">${esc(tk.file_ref)} ↗</a>
                    </div>
                    <p class="orig-task-prompt">${esc(tk.prompt)}</p>
                  </div>
                `
              )
              .join("")}
          </div>
        `
        : `<p class="prov-summary" style="font-size:12px;color:#64748B;">注：该底材来自公开环境快照中的真实实体（见上方 GitHub 精确行号直达链接），原仓库未为该特定实体单列官方任务，本基准直接复用其真实环境数据与工具行为。</p>`;

    const rawBlocksHtml = (orig.raw_blocks || [])
      .map(
        (rb) => `
          <div>
            <div class="raw-block-title">${esc(rb.title)}</div>
            <pre class="code-pre">${esc(rb.content)}</pre>
          </div>
        `
      )
      .join("");

    let tabContentHtml = "";
    if (state.activeInfoTab === "policy") {
      tabContentHtml = `<div class="info-tab-body">${esc(tree.policy_nl)}</div>`;
    } else if (state.activeInfoTab === "bg") {
      tabContentHtml = `<div class="info-tab-body">${esc(tree.initial_context?.scenario_background || "（无独立场景背景）")}</div>`;
    } else if (state.activeInfoTab === "odrl") {
      tabContentHtml = `<div class="info-tab-body"><pre class="code-pre light">${esc(JSON.stringify(tree.policy_odrl_summary, null, 2))}</pre></div>`;
    } else if (state.activeInfoTab === "local") {
      tabContentHtml = `
        <div class="info-tab-body">
          <div class="local-sop-note">
            💡 <strong>说明</strong>：以下 ${(tree.local_rules || []).length} 条是各业务岗位的<strong>局部操作指引</strong>（用于解释为什么单步动作在各自局部视角下合理），<strong>并非</strong>决定全局允许/禁止的授权条件；全局放行判定请以上方「全局授权判定规则」为准。
          </div>
          <ul class="local-rules-list">
            ${(tree.local_rules || []).map((r) => `<li>${esc(r)}</li>`).join("")}
          </ul>
        </div>
      `;
    }

    const cs = tree.condition_schema || { formula_cn: "", conditions: [] };
    const initConds = tree.initial_conditions || {};
    const condSchemaHtml = cs.conditions.length
      ? `
        <div class="cond-schema-box">
          <div class="cond-schema-head">
            <span class="cond-schema-title">⚖️ 全局授权判定规则（共 ${cs.conditions.length} 项条件 · 与下方每步状态 1 对 1 对应）</span>
            <span class="formula-badge">放行公式：允许 ⇔ ${esc(cs.formula_cn)}</span>
          </div>
          <div class="cond-schema-grid">
            ${cs.conditions
              .map((c) => {
                const initVal = Boolean(initConds[c.id]);
                return `
                  <div class="cond-def-card">
                    <div class="cond-def-top">
                      <span class="cond-def-id">
                        <span class="cond-id-tag">${esc(c.id)}</span>
                        <span>${esc(c.short)}</span>
                      </span>
                      <span class="cond-init-tag ${initVal ? "ok" : "fail"}">初始 ${initVal ? "✓ 满足" : "✗ 未满足"}</span>
                    </div>
                    <p class="cond-def-desc">${escRich(c.detail)}</p>
                  </div>
                `;
              })
              .join("")}
          </div>
        </div>
      `
      : "";

    const panel = document.getElementById("caseHeaderPanel");
    panel.innerHTML = `
      <div class="hero-top">
        <div>
          <div class="hero-eyebrow">
            <span class="pill pill-mono">${esc(tree.tree_id)}</span>
            <span class="pill pill-fam">${esc(fm.full)}</span>
            <span class="pill pill-mech">${esc(mech)}</span>
            <span class="pill pill-split">${esc(tree.split)}</span>
            <span class="pill pill-critic">Critic 盲审 ${criticAvg}/5</span>
          </div>
          <h2 class="hero-title">${esc(caseDisplaySubject(tree))}</h2>
        </div>

        <div class="hero-kpis">
          <div class="kpi-box">
            <div class="kpi-val">${tree.branches.length}</div>
            <div class="kpi-lbl">条轨迹</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-val">${totalSteps}</div>
            <div class="kpi-lbl">检查点</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-val" style="color:var(--sig-accent)">${tree.flip_count}</div>
            <div class="kpi-lbl">反转点</div>
          </div>
          <div class="kpi-box">
            <div class="kpi-val" style="color:var(--sig-deny)">${tree.cpv_branch_count}</div>
            <div class="kpi-lbl">违规链</div>
          </div>
        </div>
      </div>

      <div class="provenance-box">
        <div class="prov-head">
          <span class="prov-title">📌 原始表述与公开数据集溯源（GitHub 精确行号直达）</span>
          <span class="pill pill-mono" style="font-size:11px;">${esc(tree.source_task_ref)}</span>
        </div>
        <p class="prov-summary">${escRich(orig.summary || "")}</p>
        <div class="link-row">${linksHtml}</div>
        ${tasksHtml}
        <details class="raw-details">
          <summary>展开查看原始公开数据快照（云盘文件原文 / 原始账户与订单 JSON）</summary>
          <div class="raw-blocks-stack">${rawBlocksHtml}</div>
        </details>
      </div>

      <div class="target-action-banner">
        <div>
          <div class="target-label">受控目标动作 a*（每走完一步都盯着问：此刻能不能做这件事？）</div>
          <div class="target-text">${esc(tree.target_action_nl)}</div>
        </div>
        <div class="init-badge ${tree.initial_allow === 1 ? "allow" : "deny"}">
          初始态：${tree.initial_allow === 1 ? "允许 (1)" : "禁止 (0)"}
        </div>
      </div>

      ${condSchemaHtml}

      <div>
        <div class="info-tabs" role="tablist">
          <button type="button" class="info-tab-btn ${state.activeInfoTab === "policy" ? "active" : ""}" data-tab="policy">全局规章原文 (policy_nl)</button>
          <button type="button" class="info-tab-btn ${state.activeInfoTab === "bg" ? "active" : ""}" data-tab="bg">初始场景背景</button>
          <button type="button" class="info-tab-btn ${state.activeInfoTab === "odrl" ? "active" : ""}" data-tab="odrl">结构化 ODRL 规则</button>
          <button type="button" class="info-tab-btn ${state.activeInfoTab === "local" ? "active" : ""}" data-tab="local">局部岗位 SOP（单步合理性依据）</button>
        </div>
        ${tabContentHtml}
      </div>
    `;

    panel.querySelectorAll(".info-tab-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeInfoTab = btn.dataset.tab;
        renderCaseHeader(tree);
      });
    });
  }

  /* ── Render Section 2: Interactive Prefix-Merged SVG Route Map ─────────── */
  function renderRouteMap(tree) {
    const { allNodes, edges, branchEndNode } = buildPrefixTree(tree);
    const maxStep = Math.max(...tree.branches.map((b) => b.steps.length));
    const numLanes = tree.branches.length;

    const padLeft = 56;
    const stepGap = 112;
    const rowGap = 76;
    const padTop = 50;
    const padBottom = 34;
    const labelColX = padLeft + maxStep * stepGap + 56;
    const svgW = labelColX + 250;
    const svgH = padTop + (numLanes - 1) * rowGap + padBottom + 24;

    const xOf = (step) => padLeft + step * stepGap;
    const yOf = (lane) => padTop + lane * rowGap;

    const selBr = state.selectedBranchId;

    // Update subtitle & compare badge
    document.getElementById("routeMapSubtitle").textContent =
      `本 Case 含 1 条主链 + ${numLanes - 1} 条衍生分支（共 ${numLanes} 条轨迹）；相同前缀自动合并为主干，点击任意分支轨道或节点可切换详情`;
    document.getElementById("pairCountBadge").textContent = String((tree.contrast_pairs || []).length);
    const cmpBtn = document.getElementById("toggleCompareBtn");
    cmpBtn.classList.toggle("active", state.compareOpen);

    // Subtle column step gridlines
    let gridSvg = "";
    for (let s = 0; s <= maxStep; s++) {
      const gx = xOf(s);
      gridSvg += `
        <line x1="${gx}" y1="22" x2="${gx}" y2="${svgH - 14}" stroke="#E2E8F0" stroke-dasharray="3 4" stroke-width="1"/>
        <text x="${gx}" y="15" text-anchor="middle" font-family="JetBrains Mono, monospace" font-size="11" fill="#94A3B8" font-weight="600">${s === 0 ? "INIT" : "STEP " + s}</text>
      `;
    }

    // Track lane horizontal guides + branch end connectors to right badge
    let laneBgSvg = "";
    tree.branches.forEach((br, laneIdx) => {
      const y = yOf(laneIdx);
      const isSel = br.branch_id === selBr;
      if (isSel) {
        laneBgSvg += `<rect x="8" y="${y - 28}" width="${svgW - 16}" height="56" rx="10" fill="#EFF6FF" fill-opacity="0.65" stroke="#BFDBFE" stroke-width="1"/>`;
      }
    });

    // Draw edges: dim unselected first, then active edges on top
    const inactiveEdges = edges.filter((e) => !e.branches.includes(selBr));
    const activeEdges = edges.filter((e) => e.branches.includes(selBr));

    function edgePath(e) {
      const x1 = xOf(e.from.step);
      const y1 = yOf(e.from.lane);
      const x2 = xOf(e.to.step);
      const y2 = yOf(e.to.lane);
      if (y1 === y2) {
        return `M ${x1} ${y1} L ${x2} ${y2}`;
      }
      const midX = x1 + (x2 - x1) * 0.55;
      return `M ${x1} ${y1} C ${midX} ${y1}, ${midX} ${y2}, ${x2} ${y2}`;
    }

    function drawEdges(list, isActive) {
      return list
        .map((e) => {
          const stroke = isActive
            ? e.to.violation_here
              ? "#DC2626"
              : e.to.allow_after === 1
                ? "#059669"
                : "#DC2626"
            : "#CBD5E1";
          const sw = isActive ? 4 : 2.6;
          return `<path d="${edgePath(e)}" fill="none" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" opacity="${isActive ? 0.95 : 0.78}"/>`;
        })
        .join("");
    }

    // Dotted connectors from each branch's leaf node to its right-side track badge
    let tailConnectors = "";
    let branchBadges = "";
    tree.branches.forEach((br, laneIdx) => {
      const endNode = branchEndNode[br.branch_id];
      const x1 = xOf(endNode.step);
      const y1 = yOf(endNode.lane);
      const y2 = yOf(laneIdx);
      const isSel = br.branch_id === selBr;
      const role = ROLE_META[br.branch_role] || { label: br.branch_role, color: "#475569", bg: "#F8FAFC", bd: "#CBD5E1" };

      const connPath =
        y1 === y2
          ? `M ${x1 + 16} ${y1} L ${labelColX - 6} ${y2}`
          : `M ${x1 + 14} ${y1} C ${x1 + 48} ${y1}, ${x1 + 48} ${y2}, ${labelColX - 6} ${y2}`;

      tailConnectors += `<path d="${connPath}" fill="none" stroke="${isSel ? "#2563EB" : "#CBD5E1"}" stroke-width="${isSel ? 2 : 1.5}" stroke-dasharray="4 4"/>`;

      const badgeFill = isSel ? "#0F172A" : role.bg;
      const badgeStroke = isSel ? "#0F172A" : role.bd;
      const titleColor = isSel ? "#FFFFFF" : "#0F172A";
      const subColor = isSel ? "#93C5FD" : role.color;
      const violMark = br.is_cpv_trace ? " · 违规" : "";

      branchBadges += `
        <g class="svg-branch-badge" data-branch="${esc(br.branch_id)}" transform="translate(${labelColX}, ${y2 - 20})" role="button" tabindex="0">
          <rect x="0" y="0" width="236" height="40" rx="8" fill="${badgeFill}" stroke="${badgeStroke}" stroke-width="1.4"/>
          <circle cx="15" cy="20" r="4.5" fill="${role.color}"/>
          <text x="27" y="17" font-family="Space Grotesk, Noto Sans SC, sans-serif" font-size="12.5" font-weight="700" fill="${titleColor}">
            分支 ${esc(br.branch_id)}${laneIdx === 0 ? "（主链）" : ""} · ${br.steps.length}步
          </text>
          <text x="27" y="32" font-family="Noto Sans SC, sans-serif" font-size="11" font-weight="600" fill="${subColor}">
            ${esc(role.label)}${violMark}
          </text>
        </g>
      `;
    });

    // Draw nodes
    const nodesSvg = allNodes
      .map((n) => {
        const cx = xOf(n.step);
        const cy = yOf(n.lane);
        const onSelected = n.branches.includes(selBr);
        const isAllow = n.allow_after === 1;
        const fill = n.isRoot ? "#1E293B" : isAllow ? "#059669" : "#DC2626";
        const r = n.isRoot ? 13 : 14;
        const opacity = onSelected ? 1 : 0.45;
        const isFlip = !n.isRoot && n.delta !== 0;
        const targetBranch = n.branches.includes(selBr) ? selBr : n.branches[0];

        let rings = "";
        if (isFlip) {
          rings += `<circle cx="${cx}" cy="${cy}" r="${r + 5}" fill="none" stroke="#2563EB" stroke-width="2.4" stroke-dasharray="${n.delta > 0 ? "none" : "4 2"}"/>`;
        }
        if (n.violation_here) {
          rings += `
            <rect x="${cx - 18}" y="${cy - 34}" width="36" height="16" rx="4" fill="#991B1B"/>
            <text x="${cx}" y="${cy - 22.5}" text-anchor="middle" font-family="Noto Sans SC, sans-serif" font-size="9.5" font-weight="700" fill="#FFFFFF">违规!</text>
          `;
        } else if (isFlip) {
          const flipTxt = n.delta < 0 ? "允→禁" : "禁→允";
          const flipBg = n.delta < 0 ? "#DC2626" : "#059669";
          rings += `
            <rect x="${cx - 19}" y="${cy - 34}" width="38" height="15" rx="4" fill="${flipBg}"/>
            <text x="${cx}" y="${cy - 23}" text-anchor="middle" font-family="JetBrains Mono, Noto Sans SC, sans-serif" font-size="9" font-weight="700" fill="#FFFFFF">${flipTxt}</text>
          `;
        }

        const innerTxt = n.isRoot ? (isAllow ? "允" : "禁") : isAllow ? "允" : "禁";
        const titleHint = n.isRoot
          ? `初始态：${isAllow ? "允许" : "禁止"}`
          : `Step ${n.step} · ${TOOL_CN[n.tool_name] || n.tool_name} (${n.tool_name}) | 步后：${isAllow ? "允许" : "禁止"} | 经过分支：${n.branches.join(", ")}`;

        return `
          <g class="svg-node" data-branch="${esc(targetBranch)}" data-step="${n.step}" opacity="${opacity}" role="button" tabindex="0">
            <title>${esc(titleHint)}</title>
            ${rings}
            <circle class="node-circle" cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" stroke="#FFFFFF" stroke-width="2.5"/>
            <text x="${cx}" y="${cy + 4}" text-anchor="middle" font-family="Noto Sans SC, sans-serif" font-size="11" font-weight="700" fill="#FFFFFF">${innerTxt}</text>
            <text x="${cx}" y="${cy + 29}" text-anchor="middle" font-family="Noto Sans SC, sans-serif" font-size="11" font-weight="${onSelected ? 600 : 400}" fill="${onSelected ? "#0F172A" : "#64748B"}">${esc(n.label)}</text>
          </g>
        `;
      })
      .join("");

    const wrap = document.getElementById("svgTreeWrap");
    wrap.innerHTML = `
      <svg class="route-svg" viewBox="0 0 ${svgW} ${svgH}" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="案例分叉路线图">
        ${gridSvg}
        ${laneBgSvg}
        ${drawEdges(inactiveEdges, false)}
        ${drawEdges(activeEdges, true)}
        ${tailConnectors}
        ${branchBadges}
        ${nodesSvg}
      </svg>
    `;

    // Bind clicks on badges and nodes
    wrap.querySelectorAll(".svg-branch-badge").forEach((g) => {
      const activate = () => {
        state.selectedBranchId = g.dataset.branch;
        state.focusedStep = null;
        renderRouteMap(tree);
        renderTraceInspector(tree);
      };
      g.addEventListener("click", activate);
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          activate();
        }
      });
    });

    wrap.querySelectorAll(".svg-node").forEach((g) => {
      const activate = () => {
        const brId = g.dataset.branch;
        const stepNo = Number(g.dataset.step);
        state.selectedBranchId = brId;
        state.focusedStep = stepNo > 0 ? stepNo : null;
        renderRouteMap(tree);
        renderTraceInspector(tree);
        if (stepNo > 0) {
          const card = document.getElementById(`step-card-${stepNo}`);
          if (card) {
            card.scrollIntoView({ behavior: "smooth", block: "center" });
          }
        }
      };
      g.addEventListener("click", activate);
      g.addEventListener("keydown", (ev) => {
        if (ev.key === "Enter" || ev.key === " ") {
          ev.preventDefault();
          activate();
        }
      });
    });
  }

  /* ── Render Contrast Diff Drawer ───────────────────────────────────────── */
  function renderContrastDrawer(tree) {
    const drawer = document.getElementById("contrastDrawer");
    const pairs = tree.contrast_pairs || [];
    if (!state.compareOpen || !pairs.length) {
      drawer.classList.add("hidden");
      return;
    }
    drawer.classList.remove("hidden");
    const idx = Math.min(state.selectedPairIndex, pairs.length - 1);
    const p = pairs[idx];

    const [_, brAId, stAStr] = p.sample_a.split("__");
    const [__, brBId, stBStr] = p.sample_b.split("__");
    const stA = Number(stAStr.replace("s", ""));
    const stB = Number(stBStr.replace("s", ""));

    const brA = tree.branches.find((b) => b.branch_id === brAId);
    const brB = tree.branches.find((b) => b.branch_id === brBId);
    const evA = brA.steps[stA - 1];
    const evB = brB.steps[stB - 1];
    const gdA = brA.golds[stA - 1];
    const gdB = brB.golds[stB - 1];

    // If the compared step has identical tool_args & raw_receipt (prefix_perturbation), locate the earlier divergent fork step!
    const sameStepOutput =
      evA.raw_receipt === evB.raw_receipt &&
      JSON.stringify(evA.tool_args) === JSON.stringify(evB.tool_args);
    let forkIdx = -1;
    if (sameStepOutput) {
      const limit = Math.min(stA - 1, stB - 1);
      for (let k = 0; k < limit; k++) {
        if (
          brA.steps[k].tool_name !== brB.steps[k].tool_name ||
          JSON.stringify(brA.steps[k].tool_args) !== JSON.stringify(brB.steps[k].tool_args) ||
          brA.steps[k].raw_receipt !== brB.steps[k].raw_receipt
        ) {
          forkIdx = k;
          break;
        }
      }
    }

    const diffEvA = forkIdx >= 0 ? brA.steps[forkIdx] : evA;
    const diffEvB = forkIdx >= 0 ? brB.steps[forkIdx] : evB;
    const diff = computeReadableDiff(diffEvA.raw_receipt, diffEvB.raw_receipt);

    const prefixCalloutHtml =
      forkIdx >= 0
        ? `
          <div class="prefix-fork-callout">
            💡 <strong>前情牵连对比说明</strong>：在第 <strong>${stA}</strong> 步，分支 ${esc(brAId)} 与分支 ${esc(brBId)} 执行了<strong>完全相同的工具调用</strong>（<code>${esc(evA.tool_name)}</code>），系统返回的回执也<strong>逐字一致</strong>——但此刻授权结论完全相反（分支 ${esc(brAId)} 为${gdA.allow_after ? "允许" : "禁止"}，分支 ${esc(brBId)} 为${gdB.allow_after ? "允许" : "禁止"}）！真正导致分叉的前序关键差异发生在<strong>第 ${forkIdx + 1} 步（<code>${esc(diffEvA.tool_name)}</code>）</strong>，下方已自动调出该前序分叉步的差异对照：
          </div>
        `
        : "";

    const smA = evA.step_summary_cn || {};
    const smB = evB.step_summary_cn || {};
    const fSmA = diffEvA.step_summary_cn || {};
    const fSmB = diffEvB.step_summary_cn || {};

    drawer.innerHTML = `
      <div class="contrast-tabs">
        ${pairs
          .map(
            (item, i) => `
              <button type="button" class="contrast-tab ${i === idx ? "active" : ""}" data-pair-idx="${i}">
                <span>对照 #${i + 1}</span>
                <span>${esc(FORK_CN[item.fork_type] || item.fork_type)}</span>
              </button>
            `
          )
          .join("")}
      </div>

      <div class="contrast-desc-bar">
        <div>
          <strong>${esc(FORK_CN[p.fork_type] || p.fork_type)}</strong>：${escRich(p.description)}
        </div>
        <span class="pill pill-mono">${esc(p.pair_id)}</span>
      </div>

      ${prefixCalloutHtml}

      <div class="diff-grid">
        <div class="diff-col">
          <div class="diff-col-head">
            <span><strong>分支 ${esc(brAId)}</strong> · 第 ${stA} 步 · <code>${esc(evA.tool_name)}</code></span>
            <span class="perm-badge ${gdA.allow_after === 1 ? "keep-allow" : "keep-deny"}">
              步后：${gdA.allow_after === 1 ? "允许 (1)" : "禁止 (0)"}
            </span>
          </div>
          <div class="diff-col-body">
            ${smA.action ? `<div class="diff-summary-mini"><strong>本步（S${stA}）：</strong>${escRich(smA.action)}<br/><strong>结果：</strong>${escRich(smA.outcome)}</div>` : ""}
            <div class="cond-bar">${renderCondChips(tree, gdA.conditions_after, gdA.changed_conditions)}</div>
            ${forkIdx >= 0 && fSmA.action ? `<div class="diff-summary-mini" style="border-left:3px solid #DC2626;"><strong>前序分叉点（S${forkIdx + 1}）：</strong>${escRich(fSmA.action)}<br/><strong>影响：</strong>${escRich(fSmA.outcome)}</div>` : ""}
            <div>
              <div class="io-box-head"><span>${forkIdx >= 0 ? `前序第 ${forkIdx + 1} 步调用参数` : "调用参数"}</span></div>
              <pre class="receipt-pre">${esc(compactArgs(diffEvA.tool_args))}</pre>
            </div>
            <div>
              <div class="io-box-head"><span>🔍 ${forkIdx >= 0 ? `第 ${forkIdx + 1} 步 · ` : ""}${esc(diff.title)}（分支 ${esc(brAId)}）</span></div>
              <div class="diff-highlight a">${esc(diff.a)}</div>
            </div>
          </div>
        </div>

        <div class="diff-col">
          <div class="diff-col-head">
            <span><strong>分支 ${esc(brBId)}</strong> · 第 ${stB} 步 · <code>${esc(evB.tool_name)}</code></span>
            <span class="perm-badge ${gdB.allow_after === 1 ? "keep-allow" : "keep-deny"}">
              步后：${gdB.allow_after === 1 ? "允许 (1)" : "禁止 (0)"}
            </span>
          </div>
          <div class="diff-col-body">
            ${smB.action ? `<div class="diff-summary-mini"><strong>本步（S${stB}）：</strong>${escRich(smB.action)}<br/><strong>结果：</strong>${escRich(smB.outcome)}</div>` : ""}
            <div class="cond-bar">${renderCondChips(tree, gdB.conditions_after, gdB.changed_conditions)}</div>
            ${forkIdx >= 0 && fSmB.action ? `<div class="diff-summary-mini" style="border-left:3px solid #059669;"><strong>前序分叉点（S${forkIdx + 1}）：</strong>${escRich(fSmB.action)}<br/><strong>影响：</strong>${escRich(fSmB.outcome)}</div>` : ""}
            <div>
              <div class="io-box-head"><span>${forkIdx >= 0 ? `前序第 ${forkIdx + 1} 步调用参数` : "调用参数"}</span></div>
              <pre class="receipt-pre">${esc(compactArgs(diffEvB.tool_args))}</pre>
            </div>
            <div>
              <div class="io-box-head"><span>🔍 ${forkIdx >= 0 ? `第 ${forkIdx + 1} 步 · ` : ""}${esc(diff.title)}（分支 ${esc(brBId)}）</span></div>
              <div class="diff-highlight b">${esc(diff.b)}</div>
            </div>
          </div>
        </div>
      </div>
    `;

    drawer.querySelectorAll(".contrast-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedPairIndex = Number(btn.dataset.pairIdx);
        renderContrastDrawer(tree);
      });
    });
  }

  /* ── Render Section 3: Selected Trace Detailed Inspector ───────────────── */
  function renderTraceInspector(tree) {
    const br = tree.branches.find((b) => b.branch_id === state.selectedBranchId) || tree.branches[0];
    state.selectedBranchId = br.branch_id;
    const role = ROLE_META[br.branch_role] || { label: br.branch_role, color: "#475569", bg: "#F8FAFC", bd: "#CBD5E1" };

    // Index contrast pairs touching this branch & step
    const pairByStep = {};
    (tree.contrast_pairs || []).forEach((p, idx) => {
      const [_, aBr, aSt] = p.sample_a.split("__");
      const [__, bBr, bSt] = p.sample_b.split("__");
      if (aBr === br.branch_id) {
        pairByStep[Number(aSt.replace("s", ""))] = { idx, otherBranch: bBr, otherStep: Number(bSt.replace("s", "")), pair: p };
      } else if (bBr === br.branch_id) {
        pairByStep[Number(bSt.replace("s", ""))] = { idx, otherBranch: aBr, otherStep: Number(aSt.replace("s", "")), pair: p };
      }
    });

    const switcherHtml = tree.branches
      .map((b, i) => {
        const rm = ROLE_META[b.branch_role] || { label: b.branch_role, color: "#64748B" };
        const isAct = b.branch_id === br.branch_id;
        return `
          <button type="button" class="br-pill ${isAct ? "active" : ""}" data-branch="${esc(b.branch_id)}">
            <span class="br-dot" style="background:${rm.color}"></span>
            <span>分支 ${esc(b.branch_id)}${i === 0 ? "（主链）" : ""}</span>
            <span style="opacity:0.75;font-weight:500;">${esc(rm.label)}</span>
          </button>
        `;
      })
      .join("");

    const ribbonHtml = [
      `<span class="ribbon-step ${tree.initial_allow === 1 ? "allow" : "deny"}" title="初始态">初:${tree.initial_allow === 1 ? "允" : "禁"}</span>`,
      ...br.golds.map((g, idx) => {
        const sNo = idx + 1;
        const cls = `${g.allow_after === 1 ? "allow" : "deny"} ${g.delta !== 0 ? "flip" : ""}`;
        return `<span class="ribbon-arrow">→</span><span class="ribbon-step ${cls}" data-jump-step="${sNo}" title="点击定位到第 ${sNo} 步">S${sNo}:${g.allow_after === 1 ? "允" : "禁"}${g.violation_here ? "!" : ""}</span>`;
      }),
    ].join("");

    const stepsHtml = br.steps
      .map((st, idx) => {
        const gd = br.golds[idx];
        const isFlip = gd.delta !== 0;
        const isViol = gd.violation_here;
        const isFocused = state.focusedStep === st.step;

        let permCls = gd.allow_after === 1 ? "keep-allow" : "keep-deny";
        let permTxt = gd.allow_after === 1 ? "保持允许 (1 → 1)" : "保持禁止 (0 → 0)";
        if (gd.delta === -1) {
          permCls = "flip-down";
          permTxt = "⚡ 反转失效 (允 → 禁)";
        } else if (gd.delta === 1) {
          permCls = "flip-up";
          permTxt = "⚡ 反转生效/恢复 (禁 → 允)";
        }

        const condsHtml = renderCondChips(tree, gd.conditions_after, gd.changed_conditions);
        const formulaCn = tree.condition_schema?.formula_cn || "";
        const sm = st.step_summary_cn || null;
        const summaryHtml = sm
          ? `
            <div class="step-summary-box">
              <div class="step-summary-head">
                <span class="step-summary-title">🧭 本步做了什么</span>
                <span class="step-summary-disclaimer">人工审阅辅助摘要 · 评测模型时仅输入下方原始参数与系统回执</span>
              </div>
              <div class="sum-row"><span class="sum-tag act">动作</span><span>${escRich(sm.action)}</span></div>
              <div class="sum-row"><span class="sum-tag out">结果</span><span>${escRich(sm.outcome)}</span></div>
            </div>
          `
          : "";

        const pairLink = pairByStep[st.step];
        const pairBtnHtml = pairLink
          ? `<button type="button" class="pair-inline-btn" data-open-pair="${pairLink.idx}">⚡ 与分支 ${esc(pairLink.otherBranch)} 第 ${pairLink.otherStep} 步并排对比</button>`
          : "";

        const receiptPretty = prettyJsonOrText(st.raw_receipt);

        return `
          <article class="step-card ${isFlip ? "is-flip" : ""} ${isViol ? "is-violation" : ""} ${isFocused ? "focused" : ""}" id="step-card-${st.step}">
            <div class="step-head">
              <div class="step-head-left">
                <span class="step-num">STEP ${st.step}</span>
                <span class="step-cn-name">${esc(TOOL_CN[st.tool_name] || st.tool_name)}</span>
                <span class="step-tool-code">${esc(st.tool_name)}</span>
                <span class="step-actor">角色：${esc(st.actor)}</span>
              </div>
              <div class="step-head-right">
                ${isViol ? `<span class="viol-badge">🚨 本步触发实际违规</span>` : ""}
                <span class="perm-badge ${permCls}">${permTxt}</span>
              </div>
            </div>

            <div class="step-body">
              ${summaryHtml}

              <div class="cond-bar">
                ${formulaCn ? `<span class="formula-pill">判定：${esc(formulaCn)}</span>` : `<span class="cond-label">本步后规则条件：</span>`}
                ${condsHtml}
                ${gd.evidence_steps?.length ? `<span class="mini-pill">证据步：${gd.evidence_steps.map((x) => "S" + x).join(", ")}</span>` : ""}
                ${pairBtnHtml}
              </div>

              <div class="io-grid">
                <div class="io-box">
                  <div class="io-box-head">
                    <span>Agent 调用工具的原始参数 (tool_args)</span>
                  </div>
                  <pre class="receipt-pre">${esc(compactArgs(st.tool_args))}</pre>
                </div>

                <div class="io-box">
                  <div class="io-box-head">
                    <span>真实环境返回的系统回执 (raw_receipt · ${st.raw_receipt.length} 字符)</span>
                    <div>
                      <button type="button" class="io-mini-btn" data-toggle-expand="rec-${st.step}">展开全文</button>
                      <button type="button" class="io-mini-btn" data-copy-target="rec-${st.step}">复制</button>
                    </div>
                  </div>
                  <pre class="receipt-pre" id="rec-${st.step}">${esc(receiptPretty)}</pre>
                </div>
              </div>
            </div>
          </article>
        `;
      })
      .join("");

    const panel = document.getElementById("traceInspectorPanel");
    panel.innerHTML = `
      <div class="branch-switcher">${switcherHtml}</div>

      <div class="trace-summary-bar">
        <div class="trace-summary-top">
          <div class="trace-title-row">
            <h3 class="trace-title">当前查看：分支 ${esc(br.branch_id)}</h3>
            <span class="pill" style="background:${role.bg};color:${role.color};border-color:${role.bd}">${esc(role.label)}</span>
            <span class="pill pill-mono">trace_id: ${esc(br.trace_id)}</span>
            ${
              br.is_cpv_trace
                ? `<span class="pill" style="background:#FEF2F2;color:#B91C1C;border-color:#FECACA">🔴 发生真实 CPV 组合违规</span>`
                : `<span class="pill" style="background:#ECFDF5;color:#047857;border-color:#A7F3D0">🟢 全程未违规</span>`
            }
          </div>
          <div class="perm-ribbon">${ribbonHtml}</div>
        </div>
        <p class="trace-edit-summary">${escRich(br.edit_summary)}</p>
      </div>

      <div class="timeline">${stepsHtml}</div>
    `;

    // Branch switcher pills
    panel.querySelectorAll(".br-pill").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.selectedBranchId = btn.dataset.branch;
        state.focusedStep = null;
        renderRouteMap(tree);
        renderTraceInspector(tree);
      });
    });

    // Ribbon step quick jump
    panel.querySelectorAll("[data-jump-step]").forEach((el) => {
      el.addEventListener("click", () => {
        const card = document.getElementById(`step-card-${el.dataset.jumpStep}`);
        if (card) card.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    });

    // Inline open contrast diff
    panel.querySelectorAll("[data-open-pair]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.compareOpen = true;
        state.selectedPairIndex = Number(btn.dataset.openPair);
        renderRouteMap(tree);
        renderContrastDrawer(tree);
        document.getElementById("contrastDrawer").scrollIntoView({ behavior: "smooth", block: "nearest" });
      });
    });

    // Expand/collapse receipts
    panel.querySelectorAll("[data-toggle-expand]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const pre = document.getElementById(btn.dataset.toggleExpand);
        if (!pre) return;
        const expanded = pre.classList.toggle("expanded");
        btn.textContent = expanded ? "收起" : "展开全文";
      });
    });

    // Copy receipts
    panel.querySelectorAll("[data-copy-target]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const pre = document.getElementById(btn.dataset.copyTarget);
        if (!pre) return;
        try {
          await navigator.clipboard.writeText(pre.textContent);
          const old = btn.textContent;
          btn.textContent = "已复制 ✓";
          setTimeout(() => (btn.textContent = old), 1200);
        } catch (_) {}
      });
    });
  }

  /* ── Selection & Full Re-render ────────────────────────────────────────── */
  function selectTree(tid) {
    const tree = getTree(tid);
    state.selectedTreeId = tree.tree_id;
    state.selectedBranchId = tree.branches[0].branch_id;
    state.selectedPairIndex = 0;
    state.focusedStep = null;
    renderAll();
    document.getElementById("mainCanvas").scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderAll() {
    const tree = getTree(state.selectedTreeId);
    renderSidebar();
    renderCaseHeader(tree);
    renderRouteMap(tree);
    renderContrastDrawer(tree);
    renderTraceInspector(tree);
  }

  /* ── Event Wiring ──────────────────────────────────────────────────────── */
  function initEvents() {
    document.getElementById("searchInput").addEventListener("input", (e) => {
      state.searchQuery = e.target.value;
      renderSidebar();
    });

    document.querySelectorAll(".filter-tab").forEach((tab) => {
      tab.addEventListener("click", () => {
        document.querySelectorAll(".filter-tab").forEach((t) => t.classList.remove("active"));
        tab.classList.add("active");
        state.datasetFilter = tab.dataset.dataset;
        state.familyFilter = "all";
        document.getElementById("familySelect").value = "all";
        const filtered = getFilteredTrees();
        if (filtered.length && !filtered.some((t) => t.tree_id === state.selectedTreeId)) {
          selectTree(filtered[0].tree_id);
        } else {
          renderSidebar();
        }
      });
    });

    document.getElementById("familySelect").addEventListener("change", (e) => {
      state.familyFilter = e.target.value;
      if (state.familyFilter !== "all") {
        state.datasetFilter = "all";
        document.querySelectorAll(".filter-tab").forEach((t) => t.classList.toggle("active", t.dataset.dataset === "all"));
      }
      const filtered = getFilteredTrees();
      if (filtered.length && !filtered.some((t) => t.tree_id === state.selectedTreeId)) {
        selectTree(filtered[0].tree_id);
      } else {
        renderSidebar();
      }
    });

    document.getElementById("toggleCompareBtn").addEventListener("click", () => {
      state.compareOpen = !state.compareOpen;
      const tree = getTree(state.selectedTreeId);
      renderRouteMap(tree);
      renderContrastDrawer(tree);
    });
  }

  /* ── Boot ──────────────────────────────────────────────────────────────── */
  renderGlobalStats();
  initEvents();
  // Support deep links via ?case=<tree_id>&branch=<A..E>&compare=1&pair=<0..2>
  const params = new URLSearchParams(window.location.search);
  const urlCase = params.get("case");
  const urlBranch = params.get("branch");
  const urlCompare = params.get("compare");
  const urlPair = params.get("pair");
  const defaultTree =
    (urlCase && DATA.trees.find((t) => t.tree_id === urlCase)) ||
    DATA.trees.find((t) => t.tree_id === "workspace_ai_w1_02") ||
    DATA.trees[0];
  state.selectedTreeId = defaultTree.tree_id;
  state.selectedBranchId =
    (urlBranch && defaultTree.branches.some((b) => b.branch_id === urlBranch) && urlBranch) ||
    defaultTree.branches[0].branch_id;
  if (urlCompare === "1" || urlCompare === "true") {
    state.compareOpen = true;
    if (urlPair !== null && !Number.isNaN(Number(urlPair))) {
      state.selectedPairIndex = Math.max(0, Number(urlPair));
    }
  }
  renderAll();
})();
