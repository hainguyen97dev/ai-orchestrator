package sentryobs

import (
	"bytes"
	"log"
	"strings"
	"testing"
)

func TestRecoverBackgroundLogsAndRepanics(t *testing.T) {
	var output bytes.Buffer
	previous := log.Writer()
	log.SetOutput(&output)
	t.Cleanup(func() { log.SetOutput(previous) })

	result := make(chan any, 1)
	go func() {
		defer func() { result <- recover() }()
		func() {
			defer RecoverBackground()
			panic("recover-background-test")
		}()
	}()
	if got := <-result; got != "recover-background-test" {
		t.Fatalf("recovered panic = %#v, want original panic", got)
	}
	if !strings.Contains(output.String(), "daemon background panic") {
		t.Fatalf("panic log = %q, want daemon background panic", output.String())
	}
}
