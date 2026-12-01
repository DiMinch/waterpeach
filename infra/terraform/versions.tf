terraform {
  # S3 backend lockfiles (use_lockfile) require Terraform 1.10+.
  required_version = ">= 1.10.0"

  required_providers {
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.74.0"
    }
  }
}

provider "aws" {
  region = var.aws_region

  default_tags {
    tags = {
      Project   = "waterpeach"
      ManagedBy = "terraform"
      Env       = var.environment
    }
  }
}
