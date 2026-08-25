import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Users, FileText, Activity, Upload, PlusCircle, Megaphone } from "lucide-react";
import { StatCard } from "./StatCard";
import { useNavigate } from "@tanstack/react-router";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { toast } from "sonner";
import { statsService } from "@/lib/api/services/stats";

import { notificationsService } from "@/lib/api/services/notifications";
import { MemberDashboard } from "./MemberDashboard";

import type { NotificationItem } from "@/lib/api/services/notifications";
import { Cell, Pie, PieChart, ResponsiveContainer, Tooltip } from "recharts";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";

interface OverviewStats {
  member_count: number;
  active_members?: number;

  debt_total: number;
  document_count: number;
  music_count: number;
  notification_count: number;
  section_distribution?: Record<string, number>;
}

export function PresidentDashboard() {
  const navigate = useNavigate();
  const [stats, setStats] = useState<OverviewStats | null>(null);

  const [recentActivity, setRecentActivity] = useState<NotificationItem[]>([]);
  const [announcementDialogOpen, setAnnouncementDialogOpen] = useState(false);
  const [announcementMsg, setAnnouncementMsg] = useState("");
  const [postingAnnouncement, setPostingAnnouncement] = useState(false);

  const sectionChartData = stats?.section_distribution
    ? Object.entries(stats.section_distribution).map(([name, value]) => ({
        name: name.charAt(0).toUpperCase() + name.slice(1),
        value,
      }))
    : [];

  const hasSectionData = sectionChartData.some((d) => d.value > 0);

  const COLORS = {
    Bass: "#22c55e",
    Tenor: "#8b5cf6",
    Alto: "#ec4899",
    Soprano: "#10b981",
  };

  const loadData = () => {
    // BACKEND HANDOFF: the Node.js overview response should contain member counts,
    // section distribution, and library totals. No approval collection is requested here.
    Promise.all([statsService.overview(), notificationsService.list()])
      .then(([statsResponse, notificationsResponse]) => {
        setStats(statsResponse.data as OverviewStats);
        setRecentActivity(notificationsResponse.data.slice(0, 4));
      })

      .catch(() => toast.error("Unable to load dashboard data."));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateAnnouncement = async () => {
    if (!announcementMsg.trim()) return;
    setPostingAnnouncement(true);
    try {
      await notificationsService.createAnnouncement(announcementMsg.trim());
      toast.success("Announcement broadcast to all members.");
      setAnnouncementMsg("");
      setAnnouncementDialogOpen(false);
      loadData();
    } catch {
      toast.error("Failed to broadcast announcement.");
    } finally {
      setPostingAnnouncement(false);
    }
  };

  const totalMembers = stats?.member_count ?? stats?.active_members ?? 0;
  const activeSections = sectionChartData.filter((section) => section.value > 0).length;

  return (
    <div className="space-y-6">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between"
      >
        <div>
          <h2 className="text-xl font-bold sm:text-2xl">President's Control Center</h2>
          <p className="text-sm text-muted-foreground">
            Review choir activity, manage resources, and support the member community.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
          <Button
            size="sm"
            className="bg-gradient-primary text-primary-foreground w-full sm:w-auto"
            onClick={() => setAnnouncementDialogOpen(true)}
          >
            <Megaphone className="mr-2 h-4 w-4 shrink-0" /> <span>Announcement</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => navigate({ to: "/uploads" })}
          >
            <Upload className="mr-2 h-4 w-4 shrink-0" /> <span>Upload</span>
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={() => navigate({ to: "/members" })}
          >
            <Users className="mr-2 h-4 w-4 shrink-0" /> <span>Members</span>
          </Button>
        </div>
      </motion.div>

      {/* President Synchronized Stats Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Total Members"
          value={stats ? `${totalMembers}` : "Loading..."}
          icon={Users}
          hint="Active choir members"
          variant="primary"
        />
        <StatCard
          label="Active Sections"
          value={stats ? `${activeSections}` : "Loading..."}
          icon={Activity}
          hint="Sections with members"
          variant="gold"
          delay={0.05}
        />
        <StatCard
          label="Library Resources"
          value={stats ? `${(stats.document_count || 0) + (stats.music_count || 0)}` : "Loading..."}
          icon={FileText}
          hint="Documents and music"
          variant="success"
          delay={0.1}
        />
        <StatCard
          label="Recent Updates"
          value={stats ? `${stats.notification_count || 0}` : "Loading..."}
          icon={Megaphone}
          hint="Choir notifications"
          variant="destructive"
          delay={0.15}
        />
      </div>

      {/* Section Breakdown and Recent Activity */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2 shadow-soft">
          <CardHeader className="flex flex-row items-center justify-between gap-3 flex-wrap">
            <CardTitle className="text-base flex items-center gap-2">
              <Activity className="h-4 w-4 text-primary" /> Recent activity
            </CardTitle>
            <Badge variant="secondary">{recentActivity.length} Updates</Badge>
          </CardHeader>
          <CardContent className="space-y-3">
            {recentActivity.length ? (
              recentActivity.map((item) => (
                <div key={item.id} className="rounded-lg border border-border/70 bg-muted/40 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-sm font-medium">{item.type}</p>
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {new Date(item.created_at).toLocaleDateString()}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground">{item.message}</p>
                </div>
              ))
            ) : (
              <div className="rounded-xl border border-border/70 bg-muted/50 p-8 text-center text-sm text-muted-foreground">
                No recent activity yet.
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="shadow-soft">
          <CardHeader>
            <CardTitle className="text-base">Section breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            {hasSectionData ? (
              <div className="space-y-4">
                <div className="h-48">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={sectionChartData.filter((d) => d.value > 0)}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={45}
                        outerRadius={75}
                        paddingAngle={3}
                        stroke="oklch(0.99 0 0)"
                        strokeWidth={2}
                      >
                        {sectionChartData
                          .filter((d) => d.value > 0)
                          .map((d) => (
                            <Cell
                              key={d.name}
                              fill={COLORS[d.name as keyof typeof COLORS] ?? "#22c55e"}
                            />
                          ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs font-medium">
                  {sectionChartData.map((d) => (
                    <div key={d.name} className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: COLORS[d.name as keyof typeof COLORS] ?? "#22c55e",
                        }}
                      />
                      <span className="capitalize">{d.name}:</span>
                      <span className="text-muted-foreground">{d.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              <div className="rounded-xl border border-border/70 bg-muted/50 p-8 text-center text-sm text-muted-foreground">
                No section distribution data available. Assign members to sections.
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Shared Member Dashboard Base Information */}
      <div className="border-t border-border/60 pt-6">
        <h3 className="text-lg font-semibold mb-4">Core Member Overview</h3>
        <MemberDashboard />
      </div>

      {/* Post Announcement Dialog */}
      <Dialog open={announcementDialogOpen} onOpenChange={setAnnouncementDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-amber-500" /> Post New Announcement
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <p className="text-sm font-medium mb-1.5">Announcement Message</p>
              <textarea
                value={announcementMsg}
                onChange={(e) => setAnnouncementMsg(e.target.value)}
                placeholder="Write announcement for all choir members..."
                className="w-full min-h-[100px] p-3 text-sm rounded-md border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setAnnouncementDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-gradient-primary text-primary-foreground"
              onClick={handleCreateAnnouncement}
              disabled={postingAnnouncement || !announcementMsg.trim()}
            >
              {postingAnnouncement ? "Posting..." : "Broadcast Announcement"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
