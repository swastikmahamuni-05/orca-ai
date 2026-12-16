import { useEffect, useRef, useState } from 'react';
import { executeOrcaPipeline } from './agents/orchestrator';
import { ArtifactCanvas } from './components/artifacts/ArtifactCanvas';
import { OceanAmbientBackdrop } from './components/chat/BrandArt';
import { Composer } from './components/chat/Composer';
import { MessageList } from './components/chat/MessageList';
import { TopBar } from './components/chat/TopBar';
import { WelcomeScreen } from './components/chat/WelcomeScreen';
import { OrcaLabView } from './components/lab/OrcaLabView';
import { getHarborById } from './data/harbors';
import { PreconfiguredDemoScenario } from './data/demoScenarios';
import { IMBL_SEGMENTS, MARINE_PROTECTED_AREAS } from './data/maritimeZones';
import {
  AgentTraceStep,
  ArtifactBundle,
  ArtifactTabId,
  ChatMessage,
  DemoScenarioId,
  LanguageCode,
  ThemeMode,
  VesselClassId,
} from './data/types';
import { getVesselClass } from './data/vessels';
import { computeSafeAStarRoute } from './tools/astarRouter';
import { analyzeOceanEO } from './tools/eoOcean';
import { evaluateGeofence } from './tools/geofence';
import { fetchMarineForecast } from './tools/marineApi';
import { evaluateDeterministicSafety } from './tools/safetyEngine';

export default function App() {
  const [theme, setTheme] = useState<ThemeMode>('light');
  const [language, setLanguage] = useState<LanguageCode>('auto');
  const [vesselId, setVesselId] = useState<VesselClassId>('motorized_14m');
  const [scenario, setScenario] = useState<DemoScenarioId>('live');
  const [historicalDate, setHistoricalDate] = useState<string>('2026-12-14');
  const [sessionHarborId, setSessionHarborId] = useState<string | null>(null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isRunning, setIsRunning] = useState(false);
  const [activeTrace, setActiveTrace] = useState<AgentTraceStep[] | null>(null);
  const [labMode, setLabMode] = useState(false);

  // Slide-over Artifact Canvas starts CLOSED (0px) by default
  const [canvasOpen, setCanvasOpen] = useState(false);
  const [activeArtifact, setActiveArtifact] = useState<ArtifactBundle | null>(null);
  const [activeTab, setActiveTab] = useState<ArtifactTabId>('map');

  const scrollEndRef = useRef<HTMLDivElement | null>(null);

  const vessel = getVesselClass(vesselId);

  // Synchronize .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  // Smooth auto-scroll on new messages or trace steps
  useEffect(() => {
    scrollEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length, activeTrace]);

  // Keep active artifact vessel scale synchronized when user switches Vessel Class in TopBar
  useEffect(() => {
    setActiveArtifact((prev) => {
      if (!prev) return prev;
      if (prev.vessel.id === vessel.id) return prev;
      const updatedSafety = evaluateDeterministicSafety(prev.marine, vessel, prev.scenario);
      return {
        ...prev,
        vessel,
        safety: {
          ...updatedSafety,
          verdict: prev.critic.safetyOverrideApplied ? 'UNSAFE' : updatedSafety.verdict,
        },
      };
    });
  }, [vessel]);

  const runQueryWithContext = async (
    query: string,
    opts?: {
      harborOverride?: string;
      vesselOverride?: VesselClassId;
      scenarioOverride?: DemoScenarioId;
      resetFirst?: boolean;
    },
  ) => {
    if (!query.trim() || isRunning) return;

    const effectiveVessel = getVesselClass(opts?.vesselOverride ?? vesselId);
    const effectiveHarborId = opts?.harborOverride ?? sessionHarborId;
    const effectiveScenario = opts?.scenarioOverride ?? scenario;

    const userMsg: ChatMessage = {
      id: `user_${Date.now()}`,
      role: 'user',
      content: query.trim(),
      timestampIso: new Date().toISOString(),
      language,
    };

    const baseMessages = opts?.resetFirst ? [] : messages;
    const nextHistory = [...baseMessages, userMsg];
    setMessages(nextHistory);
    setIsRunning(true);
    setActiveTrace([]);

    try {
      const result = await executeOrcaPipeline({
        query: query.trim(),
        selectedLanguage: language,
        vessel: effectiveVessel,
        sessionHarborId: effectiveHarborId,
        scenario: effectiveScenario,
        historicalReplayDate: historicalDate,
        recentMessages: nextHistory,
        callbacks: {
          onTraceUpdate: (steps) => setActiveTrace(steps),
        },
      });

      setMessages((prev) => [...prev, result.assistantMessage]);
      if (!result.assistantMessage.isConceptual) {
        setSessionHarborId(result.resolvedHarborId);
      }

      // Open Artifact Canvas automatically on desktop when query includes forecast/map/route
      if (result.assistantMessage.artifact) {
        setActiveArtifact(result.assistantMessage.artifact);
        setActiveTab(result.assistantMessage.artifact.preferredTab);
        const isDesktop = typeof window !== 'undefined' && window.innerWidth >= 1024;
        if (result.shouldAutoOpenArtifact && isDesktop) {
          setCanvasOpen(true);
        }
      }
    } catch (err) {
      const errMsg: ChatMessage = {
        id: `err_${Date.now()}`,
        role: 'assistant',
        content: '',
        error: err instanceof Error ? err.message : 'Unexpected ORCA pipeline failure.',
        timestampIso: new Date().toISOString(),
        language,
        isConceptual: true,
      };
      setMessages((prev) => [...prev, errMsg]);
    } finally {
      setIsRunning(false);
      setActiveTrace(null);
    }
  };

  const handleSend = (query: string) => runQueryWithContext(query);

  const handleRunPreconfiguredDemo = (demo: PreconfiguredDemoScenario) => {
    setLabMode(false);
    const preservedScenario = scenario === 'historical_replay' ? 'historical_replay' : demo.dataMode;
    setSessionHarborId(demo.harborId);
    setVesselId(demo.vesselId);
    setScenario(preservedScenario);
    void runQueryWithContext(demo.query, {
      harborOverride: demo.harborId,
      vesselOverride: demo.vesselId,
      scenarioOverride: preservedScenario,
      resetFirst: true,
    });
  };

  const handleOpenArtifact = (artifact: ArtifactBundle, tab?: ArtifactTabId) => {
    setActiveArtifact(artifact);
    if (tab) setActiveTab(tab);
    setCanvasOpen(true);
  };

  const handleNewChat = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setMessages([]);
    setActiveTrace(null);
    setCanvasOpen(false);
    setActiveArtifact(null);
    setSessionHarborId(null);
    setLabMode(false);
  };

  const handleDownloadOfflinePack = async () => {
    let packArtifact = activeArtifact;

    // If user exports before first query, synthesize a live pack for the active harbor & vessel
    if (!packArtifact) {
      const defaultHarbor = getHarborById(
        sessionHarborId ??
          (scenario === 'cyclone_bob'
            ? 'visakhapatnam'
            : scenario === 'imbl_palk_bay'
              ? 'rameswaram'
              : 'ratnagiri'),
      );
      const [marine, eo] = await Promise.all([
        fetchMarineForecast(defaultHarbor, scenario, historicalDate),
        analyzeOceanEO(defaultHarbor, scenario, historicalDate),
      ]);
      const safety = evaluateDeterministicSafety(marine, vessel, scenario);
      const geofence = evaluateGeofence(defaultHarbor, eo.pfzZones, scenario);
      const route = computeSafeAStarRoute(defaultHarbor, eo.pfzZones[0], vessel, marine, scenario);
      packArtifact = {
        id: `offline_${Date.now()}`,
        title: `${defaultHarbor.name} Offline Trip Pack`,
        subtitle: 'Generated directly from live ORCA tools',
        availableTabs: ['osf_graphs', 'map', 'route_profile'],
        preferredTab: 'osf_graphs',
        defaultOsfParam: 'waves',
        defaultWmsOverlay: 'incois_pfz',
        harbor: defaultHarbor,
        vessel,
        scenario,
        marine,
        safety,
        eo,
        geofence,
        route,
        critic: {
          approved: true,
          finalVerdict: safety.verdict,
          safetyOverrideApplied: safety.overriddenByHazard,
          overrideReason: null,
          cloudFallbackFlagged: eo.opticalDegraded,
          imblCriticalFlagged: geofence.nearestImblDistanceKm <= 5,
          auditChecks: safety.deterministicRulesTriggered,
        },
        createdAtIso: new Date().toISOString(),
      };
    }

    const latestBrief =
      [...messages].reverse().find((m) => m.role === 'assistant' && m.content)?.content ??
      `Deterministic Safety Verdict: ${packArtifact.safety.verdict}. ${packArtifact.safety.limitingFactor}`;

    const offlinePayload = {
      schema: 'ORCA-ISRO-SIH26176-Offline-Trip-Pack-v1',
      exportedAtIso: new Date().toISOString(),
      scenario: packArtifact.scenario,
      harbor: packArtifact.harbor,
      vessel: packArtifact.vessel,
      safetyBriefMarkdown: latestBrief,
      deterministicSafety: packArtifact.safety,
      criticAudit: packArtifact.critic,
      forecast24h: packArtifact.marine,
      rankedPFZs: packArtifact.eo.pfzZones,
      astarRouteGeoJson: packArtifact.route.geojson,
      astarRouteSummary: {
        distanceKm: packArtifact.route.distanceKm,
        distanceNm: packArtifact.route.distanceNm,
        etaHours: packArtifact.route.etaHours,
        estimatedFuelLiters: packArtifact.route.estimatedFuelLiters,
        avoidedZones: packArtifact.route.avoidedZones,
      },
      geofenceBoundaries: {
        imblSegments: IMBL_SEGMENTS,
        marineProtectedAreas: MARINE_PROTECTED_AREAS,
        activeProximity: packArtifact.geofence,
      },
    };

    const blob = new Blob([JSON.stringify(offlinePayload, null, 2)], {
      type: 'application/json',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `orca-trip-pack-${packArtifact.harbor.id}-${new Date()
      .toISOString()
      .slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const hasMessages = messages.length > 0;
  const activeHarborName = sessionHarborId ? getHarborById(sessionHarborId).name : null;

  return (
    <div className="h-screen w-screen overflow-hidden flex flex-col bg-[var(--orca-canvas)] text-[var(--orca-body)] relative">
      {/* Ambient Ocean Orbs & Layered Paper-Cut Ocean Wave Art */}
      <OceanAmbientBackdrop />

      {/* Top Navigation Bar + Proactive Demo Scenario Alert Strip */}
      <TopBar
        theme={theme}
        language={language}
        vesselId={vesselId}
        harborId={sessionHarborId}
        scenario={scenario}
        historicalDate={historicalDate}
        hasMessages={hasMessages}
        labMode={labMode}
        onToggleLab={() => setLabMode((m) => !m)}
        onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
        onLanguageChange={setLanguage}
        onHarborChange={setSessionHarborId}
        onVesselChange={setVesselId}
        onScenarioChange={setScenario}
        onHistoricalDateChange={setHistoricalDate}
        onRunPreconfiguredDemo={handleRunPreconfiguredDemo}
        onDownloadOfflinePack={handleDownloadOfflinePack}
        onNewChat={handleNewChat}
        onQuickPrompt={handleSend}
      />

      {/* Main Split Workspace or ORCA LAB */}
      {labMode ? (
        <OrcaLabView />
      ) : (
      <main className="flex-1 min-h-0 flex relative z-10 overflow-hidden">
        {/* Chat Column */}
        <section className="flex-1 min-w-0 flex flex-col h-full relative">
          {!hasMessages ? (
            <WelcomeScreen
              language={language}
              vessel={vessel}
              harborId={sessionHarborId}
              scenario={scenario}
              isBusy={isRunning}
              onSelectHarbor={setSessionHarborId}
              onSelectScenarioMode={setScenario}
              onRunPreconfiguredDemo={handleRunPreconfiguredDemo}
              onSend={handleSend}
            />
          ) : (
            <>
              <div className="flex-1 overflow-y-auto orca-scroll px-4 sm:px-6 pt-6 pb-4">
                <div className="mx-auto w-full max-w-[760px]">
                  <MessageList
                    messages={messages}
                    activeTrace={activeTrace}
                    theme={theme}
                    activeArtifactId={canvasOpen ? activeArtifact?.id ?? null : null}
                    activeArtifactTab={canvasOpen ? activeTab : null}
                    onOpenArtifact={handleOpenArtifact}
                  />
                  <div ref={scrollEndRef} />
                </div>
              </div>

              <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2">
                <div className="mx-auto w-full max-w-[760px]">
                  <Composer
                    language={language}
                    vessel={vessel}
                    activeHarborName={activeHarborName}
                    disabled={isRunning}
                    onSubmit={handleSend}
                  />
                </div>
              </div>
            </>
          )}
        </section>

        {/* On-Demand Right-Hand Slide-Over Artifact Canvas (Starts Closed / 0px) */}
        <ArtifactCanvas
          open={canvasOpen}
          artifact={activeArtifact}
          activeTab={activeTab}
          theme={theme}
          language={language}
          onTabChange={setActiveTab}
          onClose={() => setCanvasOpen(false)}
        />
      </main>
      )}
    </div>
  );
}
