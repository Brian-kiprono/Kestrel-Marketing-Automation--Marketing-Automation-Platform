import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Background,
  Controls,
  Handle,
  MarkerType,
  MiniMap,
  Position,
  ReactFlow,
  addEdge,
  type Connection,
  type Edge,
  type Node,
  type NodeProps,
  type OnEdgesChange,
  type OnNodesChange,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { FastForward, Pause, Play, Plus, Save, UserPlus } from 'lucide-react';
import { ROLE_PERMISSIONS } from '../config/brand';
import { useWorkspace } from '../context/WorkspaceContext';
import { validateWorkflowGraph } from '../services/workflowEngine';
import type { Workflow, WorkflowEdge, WorkflowNode, WorkflowNodeCategory } from '../types/domain';
import {
  EmptyState,
  PageHeader,
  Panel,
  PrimaryButton,
  SecondaryButton,
  StatusText,
} from '../components/ui/Primitives';

type FlowNodeData = WorkflowNode['data'] & Record<string, unknown>;

function WorkflowStepNode({ data, selected }: NodeProps<Node<FlowNodeData>>) {
  const categoryColors: Record<WorkflowNodeCategory, string> = {
    trigger: 'border-blue-600 bg-blue-50/40',
    condition: 'border-amber-600 bg-amber-50/40',
    delay: 'border-slate-500 bg-slate-50',
    action: 'border-emerald-600 bg-emerald-50/40',
  };

  const categoryLabels: Record<WorkflowNodeCategory, string> = {
    trigger: 'TRIGGER',
    condition: 'CONDITION',
    delay: 'DELAY',
    action: 'ACTION',
  };

  const cat = data.category;

  return (
    <div
      className={`w-56 rounded-xl border bg-white px-3.5 py-3 shadow-xs transition-shadow ${
        categoryColors[cat] || 'border-slate-300'
      } ${selected ? 'ring-2 ring-blue-600 shadow-sm' : ''}`}
    >
      {cat !== 'trigger' && (
        <Handle
          type="target"
          position={Position.Top}
          className="w-2.5 h-2.5 bg-slate-500 border-2 border-white"
        />
      )}

      <div className="flex items-center justify-between gap-2 text-[10px] font-mono font-semibold text-slate-500">
        <span>{categoryLabels[cat]}</span>
        <span className="truncate">{data.subtype}</span>
      </div>
      <div className="text-xs font-semibold text-slate-900 mt-1 truncate">{data.label}</div>

      {cat === 'condition' ? (
        <div className="flex items-center justify-between mt-3 pt-2 border-t border-slate-100 text-[10px] font-semibold">
          <span className="text-emerald-700">True</span>
          <span className="text-red-700">False</span>
          <Handle
            type="source"
            id="true"
            position={Position.Bottom}
            style={{ left: '25%' }}
            className="w-2.5 h-2.5 bg-emerald-600 border-2 border-white"
          />
          <Handle
            type="source"
            id="false"
            position={Position.Bottom}
            style={{ left: '75%' }}
            className="w-2.5 h-2.5 bg-red-600 border-2 border-white"
          />
        </div>
      ) : (
        <Handle
          type="source"
          position={Position.Bottom}
          className="w-2.5 h-2.5 bg-blue-600 border-2 border-white"
        />
      )}
    </div>
  );
}

const nodeTypes = {
  workflowStep: WorkflowStepNode,
};

function toReactFlowNodes(nodes: WorkflowNode[]): Array<Node<FlowNodeData>> {
  return nodes.map((n) => ({
    id: n.id,
    type: 'workflowStep',
    position: n.position,
    data: { ...n.data },
  }));
}

function toReactFlowEdges(edges: WorkflowEdge[]): Edge[] {
  return edges.map((e) => ({
    id: e.id,
    source: e.source,
    target: e.target,
    sourceHandle: e.sourceHandle ?? undefined,
    label: e.label,
    markerEnd: { type: MarkerType.ArrowClosed },
  }));
}

function fromReactFlow(nodes: Array<Node<FlowNodeData>>, edges: Edge[]): {
  nodes: WorkflowNode[];
  edges: WorkflowEdge[];
} {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: 'workflowStep',
      position: n.position,
      data: {
        category: n.data.category,
        subtype: n.data.subtype,
        label: n.data.label,
        config: n.data.config || {},
      },
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? null,
      label: typeof e.label === 'string' ? e.label : undefined,
    })),
  };
}

export function WorkflowsView() {
  const {
    dataset,
    currentRole,
    saveWorkflow,
    enrollContactInWorkflow,
    runWorkflowWorker,
    notifyToast,
  } = useWorkspace();
  const canWrite = ROLE_PERMISSIONS.canWriteMarketing(currentRole);

  const [selectedWorkflowId, setSelectedWorkflowId] = useState<string | null>(null);
  const [subTab, setSubTab] = useState<'canvas' | 'queue' | 'logs'>('canvas');
  const [enrollContactId, setEnrollContactId] = useState<string>('');
  const [runningWorker, setRunningWorker] = useState(false);
  const [saving, setSaving] = useState(false);

  const activeWorkflow = useMemo(() => {
    if (!dataset) return null;
    return dataset.workflows.find((w) => w.id === selectedWorkflowId) || dataset.workflows[0] || null;
  }, [dataset, selectedWorkflowId]);

  const [wfName, setWfName] = useState('');
  const [wfStatus, setWfStatus] = useState<Workflow['status']>('draft');
  const [nodes, setNodes] = useState<Array<Node<FlowNodeData>>>([]);
  const [edges, setEdges] = useState<Edge[]>([]);
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);

  useEffect(() => {
    if (activeWorkflow) {
      setWfName(activeWorkflow.name);
      setWfStatus(activeWorkflow.status);
      setNodes(toReactFlowNodes(activeWorkflow.nodes));
      setEdges(toReactFlowEdges(activeWorkflow.edges));
      setSelectedNodeId(activeWorkflow.nodes[0]?.id || null);
    }
  }, [activeWorkflow]);

  useEffect(() => {
    if (dataset?.contacts.length && !enrollContactId) {
      setEnrollContactId(dataset.contacts[0].id);
    }
  }, [dataset?.contacts, enrollContactId]);

  const onNodesChange: OnNodesChange<Node<FlowNodeData>> = useCallback(
    (changes) => setNodes((nds) => changes.applyTo(nds)),
    []
  );

  const onEdgesChange: OnEdgesChange<Edge> = useCallback(
    (changes) => setEdges((eds) => changes.applyTo(eds)),
    []
  );

  const onConnect = useCallback((connection: Connection) => {
    const label =
      connection.sourceHandle === 'true'
        ? 'true'
        : connection.sourceHandle === 'false'
        ? 'false'
        : undefined;
    setEdges((eds) =>
      addEdge(
        {
          ...connection,
          id: `edge_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          label,
          markerEnd: { type: MarkerType.ArrowClosed },
        },
        eds
      )
    );
  }, []);

  if (!dataset) return null;

  const converted = fromReactFlow(nodes, edges);
  const validation = validateWorkflowGraph(converted.nodes, converted.edges);
  const selectedNode = nodes.find((n) => n.id === selectedNodeId) || null;

  const createNewWorkflow = async () => {
    const baseNodes: WorkflowNode[] = [
      {
        id: 'n_trig_1',
        type: 'workflowStep',
        position: { x: 220, y: 40 },
        data: {
          category: 'trigger',
          subtype: 'manual_enrollment',
          label: 'Contact Enrolled',
          config: {},
        },
      },
      {
        id: 'n_act_1',
        type: 'workflowStep',
        position: { x: 220, y: 190 },
        data: {
          category: 'action',
          subtype: 'add_tag',
          label: 'Tag Contact',
          config: { tag: 'nurtured' },
        },
      },
    ];
    const baseEdges: WorkflowEdge[] = [
      { id: 'e_1', source: 'n_trig_1', target: 'n_act_1' },
    ];
    const created = await saveWorkflow({
      name: `Automation Journey ${dataset.workflows.length + 1}`,
      description: 'New multi-step lifecycle automation',
      status: 'draft',
      version: 1,
      triggerType: 'manual_enrollment',
      nodes: baseNodes,
      edges: baseEdges,
    });
    setSelectedWorkflowId(created.id);
    setSubTab('canvas');
  };

  const addNodeToCanvas = (category: WorkflowNodeCategory) => {
    const id = `n_${category}_${Date.now().toString(36)}`;
    const defaults: Record<WorkflowNodeCategory, FlowNodeData> = {
      trigger: {
        category: 'trigger',
        subtype: 'form_submitted',
        label: 'Form Submitted',
        config: {},
      },
      condition: {
        category: 'condition',
        subtype: 'lead_score_condition',
        label: 'Lead Score >= 50',
        config: { threshold: 50 },
      },
      delay: {
        category: 'delay',
        subtype: 'wait_duration',
        label: 'Wait 60 Minutes',
        config: { minutes: 60 },
      },
      action: {
        category: 'action',
        subtype: 'add_tag',
        label: 'Add CRM Tag',
        config: { tag: 'workflow-engaged' },
      },
    };
    const nextNode: Node<FlowNodeData> = {
      id,
      type: 'workflowStep',
      position: { x: 180 + (nodes.length % 3) * 140, y: 80 + nodes.length * 95 },
      data: defaults[category],
    };
    setNodes((prev) => [...prev, nextNode]);
    setSelectedNodeId(id);
  };

  const updateSelectedNode = (patch: Partial<FlowNodeData>) => {
    if (!selectedNodeId) return;
    setNodes((prev) =>
      prev.map((n) => (n.id === selectedNodeId ? { ...n, data: { ...n.data, ...patch } } : n))
    );
  };

  const handleSaveGraph = async () => {
    if (!activeWorkflow) return;
    if (!validation.valid) {
      notifyToast(validation.errors[0], 'error');
      return;
    }
    setSaving(true);
    try {
      const triggerNode = converted.nodes.find((n) => n.data.category === 'trigger');
      await saveWorkflow({
        id: activeWorkflow.id,
        name: wfName.trim() || activeWorkflow.name,
        description: activeWorkflow.description,
        status: wfStatus,
        version: activeWorkflow.version + 1,
        triggerType: triggerNode?.data.subtype || activeWorkflow.triggerType,
        nodes: converted.nodes,
        edges: converted.edges,
        stats: activeWorkflow.stats,
      });
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Failed to save workflow', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEnroll = async () => {
    if (!activeWorkflow || !enrollContactId) return;
    try {
      await enrollContactInWorkflow(activeWorkflow.id, enrollContactId);
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Failed to enroll contact', 'error');
    }
  };

  const handleRunWorker = async (ignoreDelays: boolean) => {
    setRunningWorker(true);
    try {
      await runWorkflowWorker({ ignoreDelays });
    } catch (err) {
      notifyToast(err instanceof Error ? err.message : 'Worker execution failed', 'error');
    } finally {
      setRunningWorker(false);
    }
  };

  const pendingJobs = dataset.automationJobs.filter(
    (j) => j.status === 'pending' || j.status === 'delayed'
  ).length;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Visual Workflow Automation Engine"
        description="Build persistent customer journeys with triggers, branching conditions, wait delays, CRM mutations, and an executable job queue."
        actions={
          <>
            {canWrite && (
              <>
                <SecondaryButton disabled={runningWorker} onClick={() => handleRunWorker(false)}>
                  <Play className="w-4 h-4" />
                  Run Queue ({pendingJobs})
                </SecondaryButton>
                <SecondaryButton disabled={runningWorker} onClick={() => handleRunWorker(true)}>
                  <FastForward className="w-4 h-4" />
                  Fast-Forward Delays
                </SecondaryButton>
                <PrimaryButton onClick={createNewWorkflow}>
                  <Plus className="w-4 h-4" />
                  New Workflow
                </PrimaryButton>
              </>
            )}
          </>
        }
      />

      {dataset.workflows.length === 0 ? (
        <EmptyState
          title="No workflows configured"
          description="Create your first executable customer journey to automate lead qualification, tagging, and follow-up emails."
          action={
            canWrite ? (
              <PrimaryButton onClick={createNewWorkflow}>
                <Plus className="w-4 h-4" />
                Create First Workflow
              </PrimaryButton>
            ) : undefined
          }
        />
      ) : (
        <div className="grid gap-6 xl:grid-cols-12 items-start">
          {/* Workflow Selector & Controls */}
          <div className="xl:col-span-3 space-y-4">
            <Panel title={`Journeys (${dataset.workflows.length})`}>
              <div className="divide-y divide-slate-100 -mx-5 -my-5">
                {dataset.workflows.map((wf) => (
                  <button
                    key={wf.id}
                    type="button"
                    onClick={() => setSelectedWorkflowId(wf.id)}
                    className={`w-full text-left px-5 py-3.5 transition-colors ${
                      activeWorkflow?.id === wf.id ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-slate-900 truncate">{wf.name}</span>
                      <StatusText
                        tone={
                          wf.status === 'active'
                            ? 'positive'
                            : wf.status === 'paused'
                            ? 'warning'
                            : 'neutral'
                        }
                        label={wf.status}
                      />
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1 tabular-nums">
                      v{wf.version} · {wf.stats.enrolled} enrolled · {wf.nodes.length} steps
                    </div>
                  </button>
                ))}
              </div>
            </Panel>

            {activeWorkflow && canWrite && (
              <Panel title="Enroll Contact & Test">
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">
                      Contact to Enroll
                    </label>
                    <select
                      value={enrollContactId}
                      onChange={(e) => setEnrollContactId(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                    >
                      {dataset.contacts.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.firstName} {c.lastName} (Score {c.leadScore})
                        </option>
                      ))}
                    </select>
                  </div>
                  <PrimaryButton onClick={handleEnroll} className="w-full">
                    <UserPlus className="w-4 h-4" />
                    Enroll Into Queue
                  </PrimaryButton>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    Enrolling creates an idempotent job in the persistent queue. Click <strong>Run Queue</strong> to execute steps and write CRM updates.
                  </p>
                </div>
              </Panel>
            )}
          </div>

          {/* Right Builder / Queue / Execution Logs */}
          <div className="xl:col-span-9 space-y-4">
            {activeWorkflow && (
              <>
                {/* Builder Toolbar */}
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-3 min-w-0">
                    <input
                      value={wfName}
                      disabled={!canWrite}
                      onChange={(e) => setWfName(e.target.value)}
                      className="px-3 py-1.5 text-sm font-semibold text-slate-900 border border-slate-200 rounded-lg min-w-[220px]"
                    />
                    <select
                      value={wfStatus}
                      disabled={!canWrite}
                      onChange={(e) => setWfStatus(e.target.value as Workflow['status'])}
                      className="px-2.5 py-1.5 text-xs font-medium border border-slate-200 rounded-lg bg-white"
                    >
                      <option value="draft">Draft</option>
                      <option value="active">Active</option>
                      <option value="paused">Paused</option>
                    </select>
                    <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                      {(['canvas', 'queue', 'logs'] as const).map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setSubTab(t)}
                          className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                            subTab === t ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                          }`}
                        >
                          {t === 'queue'
                            ? `Job Queue (${dataset.automationJobs.length})`
                            : t === 'logs'
                            ? `Execution Logs (${dataset.workflowExecutions.length})`
                            : 'Flow Canvas'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {canWrite && (
                    <PrimaryButton loading={saving} onClick={handleSaveGraph}>
                      <Save className="w-4 h-4" />
                      Save v{activeWorkflow.version + 1}
                    </PrimaryButton>
                  )}
                </div>

                {!validation.valid && (
                  <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-900">
                    <strong>Graph validation:</strong> {validation.errors.join(' ')}
                  </div>
                )}

                {subTab === 'canvas' && (
                  <div className="grid gap-4 lg:grid-cols-12">
                    <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col">
                      {canWrite && (
                        <div className="px-4 py-2.5 border-b border-slate-100 flex flex-wrap items-center gap-2 bg-slate-50">
                          <span className="text-xs font-medium text-slate-600">Add Node:</span>
                          {(['condition', 'delay', 'action'] as const).map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => addNodeToCanvas(cat)}
                              className="px-2.5 py-1 text-xs font-medium bg-white border border-slate-200 rounded-md hover:bg-slate-100 capitalize"
                            >
                              + {cat}
                            </button>
                          ))}
                        </div>
                      )}
                      <div style={{ height: '480px', width: '100%' }}>
                        <ReactFlow
                          nodes={nodes}
                          edges={edges}
                          nodeTypes={nodeTypes}
                          onNodesChange={onNodesChange}
                          onEdgesChange={onEdgesChange}
                          onConnect={onConnect}
                          onNodeClick={(_e, node) => setSelectedNodeId(node.id)}
                          fitView
                        >
                          <Background gap={16} size={1} color="#e2e8f0" />
                          <Controls />
                          <MiniMap pannable zoomable />
                        </ReactFlow>
                      </div>
                    </div>

                    {/* Node Inspector */}
                    <div className="lg:col-span-4">
                      <Panel title="Step Inspector">
                        {!selectedNode ? (
                          <p className="text-xs text-slate-500">
                            Select any node on the canvas to inspect or update its execution settings.
                          </p>
                        ) : (
                          <div className="space-y-3">
                            <div>
                              <div className="text-[11px] font-mono text-slate-500 uppercase">
                                {selectedNode.data.category}
                              </div>
                              <label className="block text-xs font-medium text-slate-700 mt-2 mb-1">
                                Step Label
                              </label>
                              <input
                                value={selectedNode.data.label}
                                disabled={!canWrite}
                                onChange={(e) => updateSelectedNode({ label: e.target.value })}
                                className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                              />
                            </div>

                            {selectedNode.data.category === 'condition' && (
                              <>
                                <div>
                                  <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Condition Type
                                  </label>
                                  <select
                                    value={selectedNode.data.subtype}
                                    disabled={!canWrite}
                                    onChange={(e) =>
                                      updateSelectedNode({ subtype: e.target.value })
                                    }
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                                  >
                                    <option value="lead_score_condition">Lead Score Threshold</option>
                                    <option value="segment_membership">Segment Membership</option>
                                    <option value="email_engagement">Email Engagement Event</option>
                                    <option value="property_match">Contact Property Match</option>
                                  </select>
                                </div>
                                {selectedNode.data.subtype === 'lead_score_condition' && (
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">
                                      Minimum Score
                                    </label>
                                    <input
                                      type="number"
                                      value={Number(selectedNode.data.config.threshold ?? 50)}
                                      onChange={(e) =>
                                        updateSelectedNode({
                                          config: {
                                            ...selectedNode.data.config,
                                            threshold: Number(e.target.value),
                                          },
                                        })
                                      }
                                      className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                                    />
                                  </div>
                                )}
                                {selectedNode.data.subtype === 'segment_membership' && (
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">
                                      Segment
                                    </label>
                                    <select
                                      value={String(selectedNode.data.config.segmentId || '')}
                                      onChange={(e) =>
                                        updateSelectedNode({
                                          config: {
                                            ...selectedNode.data.config,
                                            segmentId: e.target.value,
                                          },
                                        })
                                      }
                                      className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                                    >
                                      <option value="">Select segment...</option>
                                      {dataset.segments.map((s) => (
                                        <option key={s.id} value={s.id}>
                                          {s.name}
                                        </option>
                                      ))}
                                    </select>
                                  </div>
                                )}
                              </>
                            )}

                            {selectedNode.data.category === 'delay' && (
                              <div>
                                <label className="block text-xs font-medium text-slate-700 mb-1">
                                  Wait Duration (Minutes)
                                </label>
                                <input
                                  type="number"
                                  min={1}
                                  value={Number(selectedNode.data.config.minutes ?? 60)}
                                  onChange={(e) =>
                                    updateSelectedNode({
                                      config: {
                                        ...selectedNode.data.config,
                                        minutes: Number(e.target.value),
                                      },
                                    })
                                  }
                                  className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                                />
                              </div>
                            )}

                            {selectedNode.data.category === 'action' && (
                              <>
                                <div>
                                  <label className="block text-xs font-medium text-slate-700 mb-1">
                                    Action Type
                                  </label>
                                  <select
                                    value={selectedNode.data.subtype}
                                    disabled={!canWrite}
                                    onChange={(e) =>
                                      updateSelectedNode({ subtype: e.target.value })
                                    }
                                    className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                                  >
                                    <option value="add_tag">Add Contact Tag</option>
                                    <option value="remove_tag">Remove Contact Tag</option>
                                    <option value="update_lifecycle">Update Lifecycle Stage</option>
                                    <option value="update_property">Update Contact Property</option>
                                    <option value="send_email">Send Follow-up Email</option>
                                    <option value="create_notification">Create Team Notification</option>
                                  </select>
                                </div>

                                {(selectedNode.data.subtype === 'add_tag' ||
                                  selectedNode.data.subtype === 'remove_tag') && (
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">
                                      Tag Name
                                    </label>
                                    <input
                                      value={String(selectedNode.data.config.tag || '')}
                                      onChange={(e) =>
                                        updateSelectedNode({
                                          config: { ...selectedNode.data.config, tag: e.target.value },
                                        })
                                      }
                                      className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                                    />
                                  </div>
                                )}

                                {selectedNode.data.subtype === 'update_lifecycle' && (
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">
                                      Target Lifecycle Stage
                                    </label>
                                    <select
                                      value={String(selectedNode.data.config.lifecycleStage || 'mql')}
                                      onChange={(e) =>
                                        updateSelectedNode({
                                          config: {
                                            ...selectedNode.data.config,
                                            lifecycleStage: e.target.value,
                                          },
                                        })
                                      }
                                      className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                                    >
                                      <option value="subscriber">Subscriber</option>
                                      <option value="lead">Lead</option>
                                      <option value="mql">MQL</option>
                                      <option value="sql">SQL</option>
                                      <option value="opportunity">Opportunity</option>
                                      <option value="customer">Customer</option>
                                    </select>
                                  </div>
                                )}

                                {selectedNode.data.subtype === 'send_email' && (
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">
                                      Follow-up Subject
                                    </label>
                                    <input
                                      value={String(selectedNode.data.config.subject || '')}
                                      onChange={(e) =>
                                        updateSelectedNode({
                                          config: {
                                            ...selectedNode.data.config,
                                            subject: e.target.value,
                                          },
                                        })
                                      }
                                      className="w-full px-3 py-1.5 text-sm border border-slate-200 rounded-lg"
                                    />
                                  </div>
                                )}

                                {selectedNode.data.subtype === 'create_notification' && (
                                  <div>
                                    <label className="block text-xs font-medium text-slate-700 mb-1">
                                      Team Alert Message
                                    </label>
                                    <textarea
                                      rows={2}
                                      value={String(selectedNode.data.config.message || '')}
                                      onChange={(e) =>
                                        updateSelectedNode({
                                          config: {
                                            ...selectedNode.data.config,
                                            message: e.target.value,
                                          },
                                        })
                                      }
                                      className="w-full px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                                    />
                                  </div>
                                )}
                              </>
                            )}

                            {selectedNode.data.category !== 'trigger' && canWrite && (
                              <button
                                type="button"
                                onClick={() => {
                                  setNodes((prev) => prev.filter((n) => n.id !== selectedNode.id));
                                  setEdges((prev) =>
                                    prev.filter(
                                      (e) =>
                                        e.source !== selectedNode.id && e.target !== selectedNode.id
                                    )
                                  );
                                  setSelectedNodeId(null);
                                }}
                                className="w-full mt-2 px-3 py-1.5 text-xs font-medium text-red-700 border border-red-200 rounded-lg hover:bg-red-50"
                              >
                                Remove Step
                              </button>
                            )}
                          </div>
                        )}
                      </Panel>
                    </div>
                  </div>
                )}

                {subTab === 'queue' && (
                  <Panel
                    title="Persistent Automation Job Queue"
                    subtitle="Every enrolled step executes idempotently with retry counters and delay timestamps."
                  >
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-slate-200 text-slate-500">
                          <tr>
                            <th className="py-2.5 pr-4 font-medium">Job ID</th>
                            <th className="py-2.5 pr-4 font-medium">Contact</th>
                            <th className="py-2.5 pr-4 font-medium">Node</th>
                            <th className="py-2.5 pr-4 font-medium">Status</th>
                            <th className="py-2.5 pr-4 font-medium">Scheduled For</th>
                            <th className="py-2.5 font-medium">Attempts</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums">
                          {dataset.automationJobs.map((job) => {
                            const contact = dataset.contacts.find((c) => c.id === job.contactId);
                            return (
                              <tr key={job.id}>
                                <td className="py-2.5 pr-4 font-mono text-slate-600">{job.id}</td>
                                <td className="py-2.5 pr-4 text-slate-900">
                                  {contact ? `${contact.firstName} ${contact.lastName}` : job.contactId}
                                </td>
                                <td className="py-2.5 pr-4 font-mono text-slate-700">{job.nodeId}</td>
                                <td className="py-2.5 pr-4">
                                  <StatusText
                                    tone={
                                      job.status === 'completed'
                                        ? 'positive'
                                        : job.status === 'failed'
                                        ? 'danger'
                                        : job.status === 'delayed'
                                        ? 'warning'
                                        : 'neutral'
                                    }
                                    label={job.status}
                                  />
                                </td>
                                <td className="py-2.5 pr-4 text-slate-600">
                                  {new Date(job.scheduledFor).toLocaleString()}
                                </td>
                                <td className="py-2.5 text-slate-700">
                                  {job.attempts}/{job.maxAttempts}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </Panel>
                )}

                {subTab === 'logs' && (
                  <Panel
                    title="Workflow Execution Audit Trail"
                    subtitle="Immutable step-by-step execution records produced by the worker engine."
                  >
                    <div className="divide-y divide-slate-100">
                      {dataset.workflowExecutions.map((ex) => (
                        <div key={ex.id} className="py-3 flex items-start justify-between gap-4">
                          <div className="min-w-0">
                            <div className="text-sm font-medium text-slate-900">
                              {ex.workflowName || ex.workflowId} · {ex.nodeLabel || ex.nodeType}
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5">
                              {ex.contactName || ex.contactId} — {ex.detail}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <StatusText
                              tone={
                                ex.status === 'completed'
                                  ? 'positive'
                                  : ex.status === 'failed'
                                  ? 'danger'
                                  : 'warning'
                              }
                              label={ex.status}
                            />
                            <div className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                              {new Date(ex.createdAt).toLocaleString()}
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </Panel>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
