package sessionmanager

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"testing"
)

// The native CLI fixture writes only this test's synthetic conversation tables.
// Running the real preparer through its command boundary also tests that its
// read-only connection observes publication before the S2 checkpoint fails.
func TestKiloImportCheckpointCommand(t *testing.T) {
	if os.Getenv("AO_KILO_CHECKPOINT_HELPER") != "1" {
		return
	}
	args := os.Args
	for len(args) > 0 && args[0] != "--" {
		args = args[1:]
	}
	if len(args) < 2 {
		t.Fatal("missing synthetic CLI command")
	}
	args = args[1:]
	root := os.Getenv("AO_KILO_CHECKPOINT_ROOT")
	log, err := os.OpenFile(filepath.Join(root, "commands"), os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o600)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := fmt.Fprintln(log, args[0]); err != nil {
		t.Fatal(err)
	}
	if err := log.Close(); err != nil {
		t.Fatal(err)
	}
	switch args[0] {
	case "--version":
		fmt.Println("7.8.25")
	case "export":
		body, err := os.ReadFile(filepath.Join(root, "export.json"))
		if err != nil {
			t.Fatal(err)
		}
		fmt.Print(string(body))
	case "import":
		body, err := os.ReadFile(args[1])
		if err != nil {
			t.Fatal(err)
		}
		var export struct {
			Info     struct{ ID, Directory string }
			Messages []struct {
				Info  struct{ ID, Role string }
				Parts []struct{ ID, Type, Text string }
			}
		}
		if err := json.Unmarshal(body, &export); err != nil {
			t.Fatal(err)
		}
		db, err := sql.Open("sqlite", filepath.Join(root, "kilo", "kilo.db"))
		if err != nil {
			t.Fatal(err)
		}
		if _, err := db.Exec(`INSERT INTO session (id,directory,workspace_id,parent_id,title,time_updated,time_archived) VALUES (?, ?, NULL, NULL, 'Reserved native copy', 1700000000000, NULL)`, export.Info.ID, export.Info.Directory); err != nil {
			t.Fatal(err)
		}
		for i, message := range export.Messages {
			data, err := json.Marshal(map[string]string{"role": message.Info.Role})
			if err != nil {
				t.Fatal(err)
			}
			if _, err := db.Exec(`INSERT INTO message (id,session_id,time_created,data) VALUES (?, ?, ?, ?)`, message.Info.ID, export.Info.ID, 1700000000000+i, string(data)); err != nil {
				t.Fatal(err)
			}
			for _, part := range message.Parts {
				data, err := json.Marshal(map[string]string{"type": part.Type, "text": part.Text})
				if err != nil {
					t.Fatal(err)
				}
				if _, err := db.Exec(`INSERT INTO part (id,session_id,message_id,time_created,data) VALUES (?, ?, ?, ?, ?)`, part.ID, export.Info.ID, message.Info.ID, 1700000000000+i, string(data)); err != nil {
					t.Fatal(err)
				}
			}
		}
		if source := os.Getenv("AO_KILO_CHECKPOINT_SOURCE"); source != "" {
			if _, err := db.Exec(`INSERT INTO message (id,session_id,time_created,data) VALUES ('msg_source_only',?,1700000002000,'{"role":"user"}')`, source); err != nil {
				t.Fatal(err)
			}
			if _, err := db.Exec(`INSERT INTO part (id,session_id,message_id,time_created,data) VALUES ('prt_source_only',?,'msg_source_only',1700000002000,'{"type":"text","text":"SOURCE_ONLY_LATER"}')`, source); err != nil {
				t.Fatal(err)
			}
		}
		if err := db.Close(); err != nil {
			t.Fatal(err)
		}
	default:
		t.Fatalf("unexpected synthetic CLI command: %s", args[0])
	}
	os.Exit(0)
}
