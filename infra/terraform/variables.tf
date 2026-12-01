variable "aws_region" {
  description = "AWS region for the Waterpeach API."
  type        = string
  default     = "us-east-1"
}

variable "environment" {
  description = "Deployment environment name."
  type        = string
  default     = "production"
}

variable "name_prefix" {
  type    = string
  default = "waterpeach"
}

variable "vpc_cidr" {
  description = "CIDR block for the API VPC."
  type        = string
  default     = "10.42.0.0/16"
}

variable "public_subnet_cidrs" {
  description = "Public subnets for the Express Mode ALB and Fargate tasks; use separate AZs."
  type        = list(string)
  default     = ["10.42.0.0/20", "10.42.16.0/20"]

  validation {
    condition     = length(var.public_subnet_cidrs) >= 2
    error_message = "ECS Express Mode needs public subnets in at least two Availability Zones."
  }
}

variable "cors_origins" {
  description = "Exact browser origins allowed to call the API; empty is suitable for backend-only deployments with no browser frontend."
  type        = list(string)
  default     = []

  validation {
    condition     = alltrue([for origin in var.cors_origins : startswith(origin, "https://") && !strcontains(origin, "localhost")])
    error_message = "cors_origins must contain deployed HTTPS origins only; leave it empty for backend-only access."
  }
}

variable "image_tag" {
  description = "Immutable image tag to deploy."
  type        = string
  default     = "manual-4223ff7"
}

variable "enable_service" {
  description = "Create the public HTTPS ECS service only after the runtime secret is populated."
  type        = bool
  default     = false
}

variable "log_retention_days" {
  description = "CloudWatch log retention period."
  type        = number
  default     = 14

  validation {
    condition     = contains([1, 3, 5, 7, 14, 30, 60, 90, 120, 150, 180, 365, 400, 545, 731, 1827, 3653], var.log_retention_days)
    error_message = "Use a supported CloudWatch Logs retention period."
  }
}
