import { useEffect, useRef, useState, useCallback } from "react";
import {
  Box,
  Typography,
  Paper,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  TextField,
  Stack,
  Tooltip,
  IconButton,
  Fab,
} from "@mui/material";
import moment from "moment";
import EditIcon from "@mui/icons-material/Edit";
import DeleteIcon from "@mui/icons-material/Delete";
import LockIcon from "@mui/icons-material/Lock";
import LockOpenIcon from '@mui/icons-material/LockOpen';
import { useTranslation } from "react-i18next";

// 🔌 WebSocket backend (NO polling)
const WS_URL = import.meta.env.VITE_WS_URL;

const PENDING_TIMEOUT = 5 * 60 * 1000;

type Slot = {
  time: string;
  status: "free" | "pending" | "taken";
  name: string;
  timestamp: number;
};

export default function App() {
  const { t, i18n } = useTranslation();
  const [slots, setSlots] = useState<Slot[]>([]);
  const [selected, setSelected] = useState<number | null>(null);
  const [name, setName] = useState("");
  const [now, setNow] = useState<number>(moment().valueOf());
  const [isAdmin, setIsAdmin] = useState(false);
  const [adminDialogOpen, setAdminDialogOpen] = useState(false);
  const [adminToken, setAdminToken] = useState("");
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [editName, setEditName] = useState("");
  const [title, setTitle] = useState(t("officeHours"));
  const [date, setDate] = useState("April 23.");
  const wsRef = useRef<WebSocket | null>(null);

  // 🔌 NEW: update ONE slot only
  const sendUpdateOne = useCallback(
    (index: number, status: string, name?: string) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;

      ws.send(
        JSON.stringify({
          type: "updateOne",
          index,
          status,
          name,
        }),
      );
    },
    [],
  );

  const releaseSlot = useCallback(
    (index: number | null) => {
      if (index === null) return;
      sendUpdateOne(index, "free");
    },
    [sendUpdateOne],
  );

  const cancelBooking = useCallback(() => {
    releaseSlot(selected);
    setSelected(null);
    setName("");
  }, [selected, releaseSlot]);

  const submitAdminToken = useCallback(() => {
    if (!adminToken.trim()) return;

    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    ws.send(
      JSON.stringify({
        type: "verifyAdmin",
        token: adminToken,
      }),
    );

    setAdminDialogOpen(false);
    setAdminToken("");
  }, [adminToken]);

  const logoutAdmin = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    ws.send(
      JSON.stringify({
        type: "logoutAdmin",
      }),
    );

    setAdminDialogOpen(false);
  }, []);

  const saveConfig = useCallback(() => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    ws.send(
      JSON.stringify({
        type: "adminUpdate",
        target: "config",
        title,
        date,
      }),
    );
  }, [title, date]);

  const startEdit = useCallback((index: number) => {
    setEditingIndex(index);
    setEditName(slots[index].name);
  }, [slots]);

  const confirmEdit = useCallback(() => {
    if (editingIndex === null || !editName.trim()) return;

    // 🔑 Admin jogosultsággal adminUpdate üzenetet küldünk
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    ws.send(
      JSON.stringify({
        type: "adminUpdate",
        index: editingIndex,
        status: "taken",
        name: editName,
      }),
    );

    setEditingIndex(null);
    setEditName("");
  }, [editingIndex, editName]);

  const cancelEdit = useCallback(() => {
    setEditingIndex(null);
    setEditName("");
  }, []);

  const deleteSlot = useCallback((index: number) => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;

    ws.send(
      JSON.stringify({
        type: "adminUpdate",
        index,
        status: "free",
        name: "",
      }),
    );
  }, []);

  // ⏱️ countdown ticker
  useEffect(() => {
    const t = setInterval(() => setNow(moment().valueOf()), 1000);
    return () => {
      clearInterval(t);
    };
  }, []);

  // 🔌 WebSocket connection
  useEffect(() => {
    const ws = new WebSocket(WS_URL);
    wsRef.current = ws;

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(event.data);
        if (msg.type === "state") {
          setSlots(msg.slots);
          if (msg.config) {
            setTitle(msg.config.title || t("officeHours"));
            setDate(msg.config.date || "April 23.");
          }
        } else if (msg.type === "adminVerified") {
          setIsAdmin(msg.success === true);
        } else if (msg.type === "adminLoggedOut") {
          setIsAdmin(false);
        }
      } catch (err) {
        console.error("WebSocket message error", err);
      }
    };

    ws.onerror = () => {
      console.error("WebSocket error");
    };

    return () => {
      // Just before we close the connection cancel the pending booking
      cancelBooking();
      ws.close();
    };
  }, []);

  const startBooking = (i: number) => {
    if (slots[i].status !== "free") return;

    setSelected(i);
    sendUpdateOne(i, "pending");
  };

  const confirm = () => {
    if (!name.trim() || selected === null) return;

    sendUpdateOne(selected, "taken", name);

    setSelected(null);
    setName("");
  };

  // ESC + close tab cleanup
  useEffect(() => {
    if (selected === null) return;

    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") cancelBooking();
    };

    const handleUnload = () => {
      if (selected !== null) {
        sendUpdateOne(selected, "free");
      }
    };

    window.addEventListener("keydown", handleKey);
    window.addEventListener("beforeunload", handleUnload);

    return () => {
      window.removeEventListener("keydown", handleKey);
      window.removeEventListener("beforeunload", handleUnload);
    };
  }, [selected, cancelBooking, sendUpdateOne]);

  const getRemaining = (timestamp: number) => {
    const remainingMs = Math.max(
      0,
      timestamp + PENDING_TIMEOUT - now,
    );
    const duration = moment.duration(remainingMs, "milliseconds");
    const minutes = Math.floor(duration.asMinutes());
    const seconds = duration.seconds();

    return `${minutes} ${t("minutes")} ${seconds} ${t("seconds")}`;
  };

  return (
    <Box
      sx={{
        minHeight: "100%",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        background:
          "linear-gradient(135deg, #18181b 0%, #111827 60%, #18181b 100%)",
        color: "white",
        p: { xs: 1, sm: 2, md: 4 },
      }}
    >
      {/* Admin Button */}
      <Fab
        onClick={() => setAdminDialogOpen(true)}
        sx={{
          position: "fixed",
          top: 16,
          right: 16,
          bgcolor: isAdmin ? "#10b981" : "#6b7280",
          color: "white",
          "&:hover": {
            bgcolor: isAdmin ? "#059669" : "#4b5563",
          },
          zIndex: 1000,
        }}
      >
        {isAdmin ? <LockOpenIcon/> : <LockIcon />}
      </Fab>

      {/* Language Switcher */}
      <Fab
        size="small"
        onClick={() => i18n.changeLanguage(i18n.language === "en" ? "hu" : "en")}
        sx={{
          position: "fixed",
          top: 16,
          left: 16,
          bgcolor: "#3b82f6",
          color: "white",
          "&:hover": {
            bgcolor: "#2563eb",
          },
          zIndex: 1000,
          fontWeight: 600,
          fontSize: 14,
        }}
      >
        {i18n.language.toUpperCase()}
      </Fab>
      <Paper
        elevation={8}
        sx={{
          width: "100%",
          maxWidth: 600,
          bgcolor: "rgba(30,41,59,0.95)",
          backdropFilter: "blur(12px)",
          p: { xs: 2, sm: 3 },
          borderRadius: 4,
          mx: 1,
        }}
      >
        {isAdmin ? (
          <Box sx={{ mb: 2, display: "grid", gap: 1 }}>
            <TextField
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              fullWidth
              placeholder={t("eventTitle")}
              sx={{
                input: { color: "white" },
                '& .MuiInputLabel-root': { color: "#fff" },
                fieldset: { borderColor: "rgba(148,163,184,0.35)" },
              }}
            />
            <TextField
              value={date}
              onChange={(e) => setDate(e.target.value)}
              fullWidth
              placeholder={t("eventDate")}
              sx={{
                input: { color: "white" },
                '& .MuiInputLabel-root': { color: "#fff" },
                fieldset: { borderColor: "rgba(148,163,184,0.35)" },
              }}
            />
            <Button
              onClick={saveConfig}
              variant="contained"
              color="primary"
              sx={{ fontWeight: 600 }}
            >
              {t("saveConfig")}
            </Button>
          </Box>
        ) : (
          <Typography
            variant="h5"
            align="center"
            sx={{ color: "white", letterSpacing: 1, fontWeight: 700, mb: 2 }}
          >
            {title}&nbsp;-&nbsp;{date}
          </Typography>
        )}
        <Stack spacing={2} style={{ overflow: "hidden" }}>
          {slots.map((slot, i) => (
            <Box
              key={i}
              onClick={() => slot.status === "free" && startBooking(i)}
              sx={{
                display: "flex",
                alignItems: "center",
                p: 2,
                borderRadius: 3,
                cursor: slot.status === "free" ? "pointer" : "default",
                transition: "background 0.2s",
                bgcolor:
                  slot.status === "taken"
                    ? "rgba(239,68,68,0.85)"
                    : slot.status === "pending"
                      ? "rgba(251,191,36,0.85)"
                      : "rgba(51,65,85,1)",
                "&:hover":
                  slot.status === "free"
                    ? { bgcolor: "rgba(71,85,105,1)" }
                    : {},
                gap: 1,
              }}
            >
              {/* Időpont - fix szélesség */}
              <Box sx={{ minWidth: 80, flexShrink: 0 }}>
                <Typography noWrap sx={{ color: "white", fontWeight: 500 }}>
                  {slot.time}
                </Typography>
                {slot.status === "pending" && (
                  <Typography
                    variant="caption"
                    sx={{ opacity: 0.85, color: "#fff", fontWeight: 500 }}
                  >
                    {t("expiresIn")} {getRemaining(slot.timestamp)}!
                  </Typography>
                )}
              </Box>

              {/* Név - flex, scrollolható */}
              <Box sx={{ flex: 1, minWidth: 0, overflow: "hidden" }}>
                <Tooltip
                  title={`${slot.name} ${t("bookedBy")} ${moment(slot.timestamp).format("YYYY-MM-DD HH:mm:ss")}`}
                >
                  <Typography
                    noWrap
                    sx={{
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      color: "#fff",
                      fontWeight: 500,
                      cursor: "default",
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    {slot.name}
                  </Typography>
                </Tooltip>
              </Box>

              {/* Admin ikonok - fix szélesség */}
              {isAdmin && slot.status === "taken" && (
                <Box sx={{ display: "flex", gap: 0, flexShrink: 0, background: '#1e293bf2', borderRadius: 3 }}>
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      startEdit(i);
                    }}
                    sx={{ color: "#60a5fa", p: 0.5 }}
                  >
                    <EditIcon fontSize="small" />
                  </IconButton>
                  <IconButton
                    size="small"
                    onClick={(e) => {
                      e.stopPropagation();
                      deleteSlot(i);
                    }}
                    sx={{ color: "#ef4444", p: 0.5 }}
                  >
                    <DeleteIcon fontSize="small" />
                  </IconButton>
                </Box>
              )}
            </Box>
          ))}
        </Stack>
      </Paper>
      <Dialog
        open={selected !== null}
        onClose={cancelBooking}
        slots={{ paper: "div" }}
        slotProps={{
          paper: {
            style: {
              background: "#18181b",
              color: "white",
              borderRadius: 16,
              padding: 24,
              width: 320,
              margin: "auto",
              boxShadow: "0 8px 32px 0 rgba(0,0,0,0.37)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            },
          },
          root: {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "100vh",
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            textAlign: "center",
            color: "white",
            pb: 1,
            fontWeight: 600,
            bgcolor: "transparent",
          }}
        >
          {selected !== null ? slots[selected]?.time : ""}
        </DialogTitle>
        <DialogContent sx={{ background: "transparent", width: "100%" }}>
          <TextField
            value={name}
            onChange={(e) => setName(e.target.value)}
            slotProps={{
              htmlInput: {
                maxLength: 50,
                style: { color: "white", background: "#222", borderRadius: 6 },
              },
            }}
            placeholder={t("namePlaceholder")}
            fullWidth
            sx={{
              mb: 2,
              label: { color: "#fff" },
              input: {
                color: "white",
                bgcolor: "#222",
                borderRadius: 1,
                fontWeight: 500,
              },
            }}
          />
        </DialogContent>
        <DialogActions sx={{ flexDirection: "column", gap: 1, width: "100%" }}>
          <Button
            onClick={confirm}
            variant="contained"
            color="primary"
            fullWidth
            sx={{ fontWeight: 600 }}
          >
            {t("booking")}
          </Button>
          <Button
            onClick={cancelBooking}
            color="inherit"
            fullWidth
            sx={{ opacity: 0.7, color: "#fff", fontWeight: 500 }}
          >
            {t("cancel")}
          </Button>
        </DialogActions>
      </Dialog>

      {/* Admin Token Dialog */}
      <Dialog
        open={adminDialogOpen}
        onClose={() => {
          setAdminDialogOpen(false);
          setAdminToken("");
        }}
        slots={{ paper: "div" }}
        slotProps={{
          paper: {
            style: {
              background: "#18181b",
              color: "white",
              borderRadius: 16,
              padding: 24,
              width: 320,
              margin: "auto",
              boxShadow: "0 8px 32px 0 rgba(0,0,0,0.37)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            },
          },
          root: {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "100vh",
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            textAlign: "center",
            color: "white",
            pb: 1,
            fontWeight: 600,
            bgcolor: "transparent",
          }}
        >
          {isAdmin ? t("adminLogout") : t("adminToken")}
        </DialogTitle>
        <DialogContent sx={{ background: "transparent", width: "100%" }}>
          {!isAdmin ? (
            <TextField
              value={adminToken}
              onChange={(e) => setAdminToken(e.target.value.slice(0, 50))}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  submitAdminToken();
                }
              }}
              slotProps={{
                htmlInput: {
                  maxLength: 50,
                  style: { color: "white", background: "#222", borderRadius: 6 },
                },
              }}
              placeholder={t("tokenPlaceholder")}
              type="password"
              fullWidth
              sx={{
                mb: 2,
                label: { color: "#fff" },
                input: {
                  color: "white",
                  bgcolor: "#222",
                  borderRadius: 1,
                  fontWeight: 500,
                },
              }}
            />
          ) : (
            <Typography
              sx={{
                textAlign: "center",
                color: "#10b981",
                fontWeight: 500,
                mb: 2,
              }}
            >
              {t("loginSuccess")}
            </Typography>
          )}
        </DialogContent>
        <DialogActions sx={{ flexDirection: "column", gap: 1, width: "100%" }}>
          {!isAdmin ? (
            <>
              <Button
                onClick={submitAdminToken}
                variant="contained"
                color="success"
                fullWidth
                sx={{ fontWeight: 600 }}
              >
                {t("confirm")}
              </Button>
              <Button
                onClick={() => {
                  setAdminDialogOpen(false);
                  setAdminToken("");
                }}
                color="inherit"
                fullWidth
                sx={{ opacity: 0.7, color: "#fff", fontWeight: 500 }}
              >
                {t("cancel")}
              </Button>
            </>
          ) : (
            <Button
              onClick={logoutAdmin}
              variant="contained"
              color="error"
              fullWidth
              sx={{ fontWeight: 600 }}
            >
              {t("logout")}
            </Button>
          )}
        </DialogActions>
      </Dialog>

      {/* Edit Name Dialog */}
      <Dialog
        open={editingIndex !== null}
        onClose={cancelEdit}
        slots={{ paper: "div" }}
        slotProps={{
          paper: {
            style: {
              background: "#18181b",
              color: "white",
              borderRadius: 16,
              padding: 24,
              width: 320,
              margin: "auto",
              boxShadow: "0 8px 32px 0 rgba(0,0,0,0.37)",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
            },
          },
          root: {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              minHeight: "100vh",
            },
          },
        }}
      >
        <DialogTitle
          sx={{
            textAlign: "center",
            color: "white",
            pb: 1,
            fontWeight: 600,
            bgcolor: "transparent",
          }}
        >
          {t("editName")}
        </DialogTitle>
        <DialogContent sx={{ background: "transparent", width: "100%" }}>
          <TextField
            value={editName}
            onChange={(e) => setEditName(e.target.value.slice(0, 50))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                confirmEdit();
              }
            }}
            slotProps={{
              htmlInput: {
                maxLength: 50,
                style: { color: "white", background: "#222", borderRadius: 6 },
              },
            }}
            placeholder={t("newNamePlaceholder")}
            fullWidth
            sx={{
              mb: 2,
              label: { color: "#fff" },
              input: {
                color: "white",
                bgcolor: "#222",
                borderRadius: 1,
                fontWeight: 500,
              },
            }}
          />
        </DialogContent>
        <DialogActions sx={{ flexDirection: "column", gap: 1, width: "100%" }}>
          <Button
            onClick={confirmEdit}
            variant="contained"
            color="primary"
            fullWidth
            sx={{ fontWeight: 600 }}
          >
            {t("save")}
          </Button>
          <Button
            onClick={cancelEdit}
            color="inherit"
            fullWidth
            sx={{ opacity: 0.7, color: "#fff", fontWeight: 500 }}
          >
            Mégse
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
