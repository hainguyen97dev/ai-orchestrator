package shellagent

import (
	"strings"
	"testing"
)

func TestLooksLikeApprovalPrompt(t *testing.T) {
	tests := []struct {
		name   string
		screen string
		want   bool
	}{
		{"claude permission dialog", "Bash command\n  rm -rf build\n\n Do you want to proceed?\n \x1b[36m❯ 1. Yes\x1b[0m\n   2. No", true},
		{"codex approval", "Would you like to run the following command?\n  $ npm test\n› 1. Yes, proceed", true},
		{"yes/no confirmation", "Overwrite config? (y/n)", true},
		{"idle prompt", "✻ Welcome back\n\n> \n  ? for shortcuts", false},
		{"question far above the live screen", "Do you want to proceed?\n" + strings.Repeat("output\n", 30) + "> ", false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			if got := looksLikeApprovalPrompt(tt.screen); got != tt.want {
				t.Fatalf("looksLikeApprovalPrompt() = %v, want %v", got, tt.want)
			}
		})
	}
}
